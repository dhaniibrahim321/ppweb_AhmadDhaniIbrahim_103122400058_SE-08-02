import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { RequestHandler } from 'express';
import * as helmetModule from 'helmet';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

function resolveHelmet(): () => RequestHandler {
  const first = (helmetModule as { default?: unknown }).default;
  if (typeof first === 'function') {
    return first as () => RequestHandler;
  }
  const second = (first as { default?: unknown } | undefined)?.default;
  if (typeof second === 'function') {
    return second as () => RequestHandler;
  }
  return helmetModule as unknown as () => RequestHandler;
}

function parseCorsOrigins(raw?: string): string | string[] {
  if (!raw || raw.trim() === '') {
    return 'http://localhost:5173';
  }
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length === 1 ? origins[0] : origins;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const helmet = resolveHelmet();
  app.use(helmet());
  app.enableCors({ origin: parseCorsOrigins(process.env.CORS_ORIGIN) });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();
