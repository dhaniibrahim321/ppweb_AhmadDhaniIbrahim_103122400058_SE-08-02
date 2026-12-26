import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { RateLimit } from '../common/guards/rate-limit.guard.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AiService } from './ai.service.js';
import { DraftProductDto } from './dto/draft-product.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @RateLimit({ limit: 10, ttl: 60_000 })
  @Post('draft-product')
  @HttpCode(HttpStatus.OK)
  draftProduct(@Body() dto: DraftProductDto) {
    return this.aiService.draftProduct(dto);
  }
}
