import {
  METADATA_RATE_MAX_ATTEMPTS,
  METADATA_RATE_WINDOW_MS,
} from 'src/common/metadata-limits';
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type Redis from 'ioredis';
import type { Request, Response } from 'express';
import { countInWindow, limitsRedis } from 'src/common/fixed-window';

@Injectable()
export class MetadataRateGuard implements CanActivate, OnModuleDestroy {
  private readonly redis: Redis;
  constructor(config: ConfigService) {
    this.redis = limitsRedis(config);
  }
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: { stakeKey?: string } }>();
    if (!req.user?.stakeKey) throw new UnauthorizedException();
    const key = createHash('sha256').update(req.user.stakeKey).digest('hex');
    const { count, secondsLeft } = await countInWindow(
      this.redis,
      `metadata:validate:${key}`,
      METADATA_RATE_WINDOW_MS,
    ).catch(() => {
      throw new ServiceUnavailableException(
        'Metadata validation is temporarily unavailable',
      );
    });
    if (count > METADATA_RATE_MAX_ATTEMPTS) {
      http
        .getResponse<Response>()
        .setHeader('Retry-After', String(secondsLeft));
      throw new HttpException('Too many metadata validation requests', 429);
    }
    return true;
  }
  onModuleDestroy() {
    this.redis.disconnect();
  }
}
