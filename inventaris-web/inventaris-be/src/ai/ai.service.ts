import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { DraftProductDto } from './dto/draft-product.dto.js';
import {
  normalizeProductDraft,
  ProductDraft,
} from './normalize-product-draft.js';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const DEFAULT_GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

function extractJsonObject(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return {};
  try {
    return JSON.parse(cleaned);
  } catch {
    return {};
  }
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async draftProduct(dto: DraftProductDto): Promise<ProductDraft> {
    const apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY belum dikonfigurasi di file .env backend',
      );
    }

    const customModel = this.config.get<string>('GEMINI_MODEL')?.trim();
    const models = customModel ? [customModel] : DEFAULT_GEMINI_MODELS;

    const categories = await this.prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    const validCategoryIds = new Set(categories.map((c) => c.id));

    const categoryList =
      categories.length > 0
        ? categories.map((c) => `- id: "${c.id}", name: "${c.name}"`).join('\n')
        : '(belum ada kategori di database)';

    const instruction = [
      'Anda adalah asisten entri data inventaris toko berbahasa Indonesia.',
      'Ubah teks catatan pengguna menjadi satu objek JSON draf produk dengan tepat field berikut:',
      '- name: string (nama produk yang rapi)',
      '- sku: string (kode SKU singkat huruf kapital & angka/tanda hubung, misal "TBS-450")',
      '- description: string (deskripsi singkat produk 1 kalimat dalam bahasa Indonesia)',
      '- price: integer >= 0 (harga satuan dalam Rupiah tanpa titik/simbol, 0 bila tidak disebut)',
      '- stock: integer >= 0 (jumlah stok awal, 0 bila tidak disebut)',
      '- minStock: integer >= 0 (batas stok menipis, 5 bila tidak disebut)',
      '- categoryId: string (HARUS salah satu id dari daftar kategori di bawah, atau "" bila tidak ada yang cocok)',
      '',
      'Daftar kategori yang tersedia:',
      categoryList,
      '',
      'Kembalikan HANYA objek JSON valid tanpa penjelasan tambahan.',
      `Catatan pengguna: "${dto.prompt}"`,
    ].join('\n');

    let payload: GeminiResponse | null = null;

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: instruction }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `Gemini fetch failed (model=${model}): ${reason}`,
        );
        if (i < models.length - 1) {
          this.logger.warn(
            `Mencoba model cadangan Gemini: ${models[i + 1]}`,
          );
          continue;
        }
        throw new BadGatewayException(
          'Gagal terhubung ke layanan Gemini API (timeout atau jaringan bermasalah)',
        );
      }

      if (response.ok) {
        payload = (await response.json()) as GeminiResponse;
        break;
      }

      const errorDetail = await response.text().catch(() => '');
      this.logger.error(
        `Gemini API error ${response.status} (model=${model}): ${errorDetail.slice(0, 300)}`,
      );

      const canFallback =
        i < models.length - 1 &&
        (response.status === 503 || response.status === 404);
      if (canFallback) {
        this.logger.warn(
          `Mencoba model cadangan Gemini: ${models[i + 1]}`,
        );
        continue;
      }

      if (response.status === 429) {
        throw new HttpException(
          'Kuota Gemini API sedang terbatas, coba lagi sebentar lagi',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new ServiceUnavailableException(
          'API key Gemini tidak valid atau tidak memiliki izin',
        );
      }
      if (response.status === 503) {
        throw new ServiceUnavailableException(
          'Server Gemini sedang sibuk (503), silakan klik kirim ulang beberapa detik lagi',
        );
      }
      throw new BadGatewayException(
        `Layanan Gemini API mengembalikan error (${response.status})`,
      );
    }

    const rawText =
      payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = extractJsonObject(rawText);

    return normalizeProductDraft(parsed, validCategoryIds);
  }
}
