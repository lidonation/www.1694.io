import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import { treasuryQuerySchema, type TreasuryQuery } from './analytics.schemas';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import type { DRepAnalytics } from './drep-analytics.types';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly drepAnalytics: DRepAnalyticsService,
    @Inject(AnalyticsService) private readonly analytics: AnalyticsService,
  ) {}

  @Get('dreps')
  dreps(
    @Query('from') from?: unknown,
    @Query('to') to?: unknown,
  ): Promise<DRepAnalytics> {
    return this.drepAnalytics.getDReps(from, to);
  }

  @Get('treasury')
  @Header('Cache-Control', 'public, max-age=60')
  treasury(
    @Query(new ZodValidationPipe(treasuryQuerySchema)) query: TreasuryQuery,
  ) {
    return this.analytics.treasury(query);
  }
}
