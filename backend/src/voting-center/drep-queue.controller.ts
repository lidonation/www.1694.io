import { Controller, Get, Header, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { DrepQueueService } from './drep-queue.service';

/** DRep-only: a delegator session gets 403 wrong_governance_role, no session 401. */
@Controller('voting-center')
export class DrepQueueController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly queue: DrepQueueService,
  ) {}

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  async read(@Req() request: Request) {
    const { credential } = await this.sessions.require(request, 'drep');
    return this.queue.queue(credential);
  }

  @Get('actions/:action/review')
  @Header('Cache-Control', 'no-store')
  async review(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Req() request: Request,
  ) {
    const { credential } = await this.sessions.require(request, 'drep');
    return this.queue.review(credential, action);
  }
}
