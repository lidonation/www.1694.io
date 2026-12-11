import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import {
  DRepVotingPowerHistoryService,
  votingPowerPeriodSchema,
  type VotingPowerPeriod,
} from './drep-voting-power-history.service';

@Controller('analytics/dreps')
export class DRepVotingPowerHistoryController {
  constructor(private readonly history: DRepVotingPowerHistoryService) {}

  @Get('voting-power-history')
  @Header('Cache-Control', 'no-store')
  networkVotingPower(
    @Query(new ZodValidationPipe(votingPowerPeriodSchema))
    period: VotingPowerPeriod,
  ) {
    return this.history.getNetwork(period);
  }

  @Get('treasury-turnout')
  @Header('Cache-Control', 'no-store')
  treasuryTurnout(@Query() action: unknown) {
    return this.history.getTreasuryTurnout(action);
  }

  @Get(':credential/voting-power')
  @Header('Cache-Control', 'no-store')
  votingPower(
    @Param('credential') credential: string,
    @Query(new ZodValidationPipe(votingPowerPeriodSchema))
    period: VotingPowerPeriod,
  ) {
    return this.history.get(credential, period);
  }
}
