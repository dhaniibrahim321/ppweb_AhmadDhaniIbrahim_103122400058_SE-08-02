import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import type { Mock } from 'vitest';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { normalizeProductDraft } from './normalize-product-draft.js';

describe('normalizeProductDraft', () => {
  const validCategories = new Set(['cat-minuman', 'cat-makanan']);

  it('menormalkan objek valid dari model AI', () => {
    const result = normalizeProductDraft(
      {
        name: '  Kopi Susu Gula Aren 250ml  ',
        sku: ' ksga-250! ',
        description: '  Minuman kopi susu siap minum.  ',
        price: 15000,
        stock: '12',
        minStock: 4,
        categoryId: 'cat-minuman',
      },
      validCategories,
    );

    expect(result).toEqual({
      name: 'Kopi Susu Gula Aren 250ml',
      sku: 'KSGA-250',
      description: 'Minuman kopi susu siap minum.',
      price: 15000,
      stock: 12,
      minStock: 4,
      categoryId: 'cat-minuman',
    });
  });

  it('memberi fallback aman saat field salah tipe, negatif, atau bukan objek', () => {
    expect(normalizeProductDraft(null, validCategories)).toEqual({
      name: '',
      sku: '',
      description: '',
      price: 0,
      stock: 0,
      minStock: 5,
      categoryId: '',
    });

    expect(
      normalizeProductDraft(
        {
          name: 123,
          sku: null,
          description: {},
          price: -5000,
          stock: 'bukan-angka',
          minStock: -1,
          categoryId: 'uuid-halusinasi-tidak-ada',
        },
        validCategories,
      ),
    ).toEqual({
      name: '',
      sku: '',
      description: '',
      price: 0,
      stock: 0,
      minStock: 5,
      categoryId: '',
    });
  });
});

describe('AiService', () => {
  let service: AiService;
  let config: { get: Mock };
  let prisma: { category: { findMany: Mock } };
  let fetchMock: Mock;

  beforeEach(async () => {
    config = {
      get: vi.fn((key: string) => {
        if (key === 'GEMINI_API_KEY') return 'test-gemini-key';
        return undefined;
      }),
    };
    prisma = {
      category: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'cat-1', name: 'Minuman' },
        ]),
      },
    };

    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: ConfigService, useValue: config },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('melempar ServiceUnavailableException bila GEMINI_API_KEY kosong', async () => {
    config.get.mockReturnValue('');

    await expect(
      service.draftProduct({ prompt: 'Teh Botol 5000' }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('memanggil Gemini lewat header x-goog-api-key dan menormalkan hasil JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"name":"Teh Botol","sku":"tb-01","description":"Teh manis dingin","price":5000,"stock":10,"minStock":3,"categoryId":"cat-1"}\n```',
                  },
                ],
              },
            },
          ],
        }),
    });

    const result = await service.draftProduct({
      prompt: 'Teh Botol minuman harga 5000 stok 10',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('gemini-flash-lite-latest:generateContent');
    expect(url).not.toContain('test-gemini-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key',
    );
    expect(result).toEqual({
      name: 'Teh Botol',
      sku: 'TB-01',
      description: 'Teh manis dingin',
      price: 5000,
      stock: 10,
      minStock: 3,
      categoryId: 'cat-1',
    });
  });

  it('melempar 429 saat Gemini mengembalikan status 429', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      text: () => Promise.resolve('rate limited'),
    });

    await expect(
      service.draftProduct({ prompt: 'Teh Botol 5000' }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof HttpException &&
        err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );
  });

  it('fallback otomatis ke gemini-flash-latest saat model utama mengembalikan 503', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: () => Promise.resolve('overloaded'),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: '{"name":"Coca Cola","sku":"CC-01","description":"Minuman bersoda","price":5000,"stock":10,"minStock":5,"categoryId":"cat-1"}',
                    },
                  ],
                },
              },
            ],
          }),
      });

    const result = await service.draftProduct({
      prompt: 'tambahin coca cola, stok 10, harga 5000',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain(
      'gemini-flash-latest:generateContent',
    );
    expect(result.name).toBe('Coca Cola');
  });

  it('melempar BadGatewayException saat fetch gagal/timeout', async () => {
    fetchMock.mockRejectedValue(new Error('network error'));

    await expect(
      service.draftProduct({ prompt: 'Teh Botol 5000' }),
    ).rejects.toThrow(BadGatewayException);
  });
});

describe('AiController', () => {
  it('dilindungi JwtAuthGuard di tingkat kelas', () => {
    const guards = new Reflector().get<unknown[]>('__guards__', AiController);
    expect(guards).toEqual([JwtAuthGuard]);
  });
});
