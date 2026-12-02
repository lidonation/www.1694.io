import { Controller, Get, Query } from '@nestjs/common';
import { DRepAnalyticsService } from './drep-analytics.service';
import type { DRepAnalytics } from './drep-analytics.types';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly drepAnalytics: DRepAnalyticsService) {}

  @Get('dreps')
  dreps(
    @Query('from') from?: unknown,
    @Query('to') to?: unknown,
  ): Promise<DRepAnalytics> {
    return this.drepAnalytics.getDReps(from, to);
  }
}
