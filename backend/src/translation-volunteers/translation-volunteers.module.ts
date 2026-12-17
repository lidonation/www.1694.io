import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Module,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { ZodValidationPipe } from '../common/validation';
import {
  disputeClient,
  disputeClientBucket,
} from '../entity-disputes/dispute-client';
import {
  volunteerInput,
  type VolunteerInput,
} from './translation-volunteers.contract';
import { WeblateReviewerMetrics } from './weblate-reviewer-metrics';

@Controller('translation-volunteers')
export class TranslationVolunteersController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly metrics: WeblateReviewerMetrics,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  reviewerMetrics() {
    return this.metrics.read();
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(202)
  async submit(
    @Body(new ZodValidationPipe(volunteerInput)) input: VolunteerInput,
    @Req() req: Request,
  ) {
    const unavailable = () =>
      new ServiceUnavailableException('Signup is temporarily unavailable');
    const secret = this.config.get<string>('JWT_SECRET');
    if (!secret || !this.runtimeConfig.isEnabled('translation-intake'))
      throw unavailable();
    let bucket: string;
    try {
      const client = disputeClient(
        req,
        this.config.get<string>('ENTITY_DISPUTE_TRUSTED_PROXIES'),
      );
      bucket = createHmac('sha256', secret)
        .update(`translation-volunteers:${disputeClientBucket(client)}`)
        .digest('hex');
    } catch {
      throw unavailable();
    }
    try {
      const accepted = await this.db.transaction(async (m) => {
        const rate: unknown[] = await m.query(
          `
          INSERT INTO translation_volunteer_quota AS quota (bucket, window_start, attempts)
          VALUES ($1, statement_timestamp(), 1)
          ON CONFLICT (bucket) DO UPDATE
            SET (window_start, attempts) = (
              SELECT CASE WHEN expired THEN EXCLUDED.window_start ELSE quota.window_start END,
                     CASE WHEN expired THEN 1 ELSE quota.attempts + 1 END
              FROM (SELECT quota.window_start <= EXCLUDED.window_start - interval '1 minute' AS expired) AS current_window
            )
            WHERE quota.attempts < 5 OR quota.window_start <= EXCLUDED.window_start - interval '1 minute'
          RETURNING 1`,
          [bucket],
        );
        if (!this.runtimeConfig.isEnabled('translation-intake'))
          throw unavailable();
        if (!rate.length) return false;
        await m.query(
          `INSERT INTO translation_volunteer_requests (username, locale)
          VALUES ($1, $2) ON CONFLICT ((lower(username COLLATE "C")), locale) DO NOTHING`,
          [input.username, input.locale],
        );
        await m.query(
          `DELETE FROM translation_volunteer_quota WHERE window_start < statement_timestamp() - interval '10 minutes'`,
        );
        return true;
      });
      if (!accepted)
        throw new HttpException('Please wait before retrying', 429);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // A driver error may include a private username in bound parameters or details.
      throw unavailable();
    }
    return { received: true } as const;
  }
}

@Module({
  controllers: [TranslationVolunteersController],
  providers: [WeblateReviewerMetrics],
})
export class TranslationVolunteersModule {}
