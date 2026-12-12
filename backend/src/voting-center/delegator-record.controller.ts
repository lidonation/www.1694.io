import { Controller, Get, Header, Req } from '@nestjs/common';
import type { Request } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { DelegatorRecordService } from './delegator-record.service';

@Controller('voting-center')
export class DelegatorRecordController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly record: DelegatorRecordService,
  ) {}

  @Get('record')
  @Header('Cache-Control', 'no-store')
  async read(@Req() request: Request) {
    const { credential, delegatedTo } = await this.sessions.require(
      request,
      'delegator',
    );
    return this.record.read(credential, delegatedTo);
  }
}
