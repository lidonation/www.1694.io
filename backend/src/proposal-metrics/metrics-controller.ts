import { Controller, Get, Param, Query } from '@nestjs/common';
import { MetricsService } from './metrics-service';
import { ZodValidationPipe } from 'src/common/validation';
import { catalystUsernameParam, metricsQuerySchema } from './metrics.schemas';
import type { MetricsQuery } from './metrics.schemas';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get()
  async getMetrics(
    @Query(new ZodValidationPipe(metricsQuerySchema))
    { s: search, category, committee }: MetricsQuery,
  ) {
    return this.metricsService.getProposalMetrics(search, category, committee);
  }

  @Get('catalyst-proposals/:username')
  async getCatalystParticipation(
    @Param('username', new ZodValidationPipe(catalystUsernameParam))
    username: string,
  ) {
    return await this.metricsService.getCatalystParticipation(username);
  }
}
