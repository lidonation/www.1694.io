import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import { treasuryQuerySchema, type TreasuryQuery } from './analytics.schemas';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    @Inject(AnalyticsService) private readonly analytics: AnalyticsService,
  ) {}

  @Get('treasury')
  @Header('Cache-Control', 'public, max-age=60')
  treasury(
    @Query(new ZodValidationPipe(treasuryQuerySchema)) query: TreasuryQuery,
  ) {
    return this.analytics.treasury(query);
  }
}
