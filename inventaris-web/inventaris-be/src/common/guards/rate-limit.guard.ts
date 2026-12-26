import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

export interface RateLimitOptions {
  limit: number;
  ttl: number;
}

const RATE_LIMIT_KEY = 'rate_limit_options';
const DEFAULT_RATE_LIMIT: RateLimitOptions = { limit: 60, ttl: 60_000 };

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);

interface BucketEntry {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, BucketEntry>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const options =
      this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? DEFAULT_RATE_LIMIT;

    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(forwarded)
        ? forwarded[0]
        : forwarded?.split(',')[0]?.trim()) ||
      req.ip ||
      'unknown';

    const handlerKey = `${context.getClass().name}:${context.getHandler().name}`;
    const key = `${ip}:${handlerKey}`;
    const now = Date.now();

    const entry = this.hits.get(key);
    if (!entry || now >= entry.resetAt) {
      this.hits.set(key, { count: 1, resetAt: now + options.ttl });
      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(options.limit - 1, 0)));
      return true;
    }

    entry.count += 1;
    const remaining = Math.max(options.limit - entry.count, 0);
    res.setHeader('X-RateLimit-Limit', String(options.limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > options.limit) {
      const retryAfterSec = Math.max(Math.ceil((entry.resetAt - now) / 1000), 1);
      res.setHeader('Retry-After', String(retryAfterSec));
      throw new HttpException(
        'Terlalu banyak permintaan, coba lagi sebentar lagi',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
