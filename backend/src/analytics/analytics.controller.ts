import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  treasuryQuerySchema,
  type TreasuryQuery,
  analyticsPeriodQuerySchema,
  type AnalyticsPeriodQuery,
} from './analytics.schemas';
import { AnalyticsService } from './analytics.service';
import { DelegationAnalyticsService } from './delegation-analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';
import { GovernanceActionAnalyticsService } from './governance-action-analytics.service';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';
import type { VotingBodiesAnalytics } from './voting-bodies-analytics.types';
import type { DRepAnalytics } from './drep-analytics.types';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly drepAnalytics: DRepAnalyticsService,
    @Inject(GovernanceActionAnalyticsService)
    private readonly governanceActionsAnalytics: GovernanceActionAnalyticsService,
    @Inject(AnalyticsService) private readonly analytics: AnalyticsService,
    @Inject(VotingBodiesAnalyticsService)
    private readonly votingBodiesAnalytics: VotingBodiesAnalyticsService,
    @Inject(DelegationAnalyticsService)
    private readonly delegationAnalytics: DelegationAnalyticsService,
  ) {}

  @Get('delegation')
  @Header('Cache-Control', 'public, max-age=60')
  delegation(
    @Query(new ZodValidationPipe(analyticsPeriodQuerySchema))
    query: AnalyticsPeriodQuery,
  ) {
    return this.delegationAnalytics.getDelegation(query.from, query.to);
  }

  @Get('dreps')
  dreps(
    @Query('from') from?: unknown,
    @Query('to') to?: unknown,
  ): Promise<DRepAnalytics> {
    return this.drepAnalytics.getDReps(from, to);
  }

  @Get('governance-actions')
  @Header('Cache-Control', 'public, max-age=60')
  governanceActions(
    @Query(new ZodValidationPipe(treasuryQuerySchema)) query: TreasuryQuery,
  ) {
    return this.governanceActionsAnalytics.getActions(query);
  }

  @Get('voting-bodies')
  @Header('Cache-Control', 'public, max-age=60')
  votingBodies(
    @Query(new ZodValidationPipe(analyticsPeriodQuerySchema))
    query: AnalyticsPeriodQuery,
  ): Promise<VotingBodiesAnalytics> {
    return this.votingBodiesAnalytics.getVotingBodies(query.from, query.to);
  }

  @Get('treasury')
  @Header('Cache-Control', 'public, max-age=60')
  treasury(
    @Query(new ZodValidationPipe(treasuryQuerySchema)) query: TreasuryQuery,
  ) {
    return this.analytics.treasury(query);
  }
}
