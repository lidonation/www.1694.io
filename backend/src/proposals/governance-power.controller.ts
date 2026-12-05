import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DbsyncGovernanceAdapter } from './dbsync-governance.adapter';
import { GovernanceSourceUnavailable } from './governance-read.contract';

@Controller('governance-analytics')
export class GovernancePowerController {
  constructor(private readonly source: DbsyncGovernanceAdapter) {}

  @Get('voting-power/:role/:credential')
  async votingPower(
    @Param('role') role: string,
    @Param('credential') credential: string,
    @Query('from', ParseIntPipe) from: number,
    @Query('to', ParseIntPipe) to: number,
  ) {
    if (role !== 'drep' && role !== 'spo')
      throw new BadRequestException('Use drep or spo');
    try {
      const epochs = await this.source.votingPower(role, credential, from, to);
      return { source: 'dbsync', unit: 'lovelace', epochs };
    } catch (error) {
      if (error instanceof GovernanceSourceUnavailable) {
        throw new ServiceUnavailableException(
          'Historical voting power is unavailable for this range',
        );
      }
      throw error;
    }
  }
}
