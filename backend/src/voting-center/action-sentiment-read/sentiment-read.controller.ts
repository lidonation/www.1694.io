import { Controller, Get, Header, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { actionRef } from '../../action-surveys/action-surveys.contract';
import { GovernanceSessionService } from '../../auth/governance-session.service';
import { ZodValidationPipe } from '../../common/validation';
import { SentimentReadService } from './sentiment-read.service';

@Controller('voting-center')
export class SentimentReadController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly sentiment: SentimentReadService,
  ) {}

  // No app-side rate limit: the Cardano gateway budgets this route itself,
  // and behind the ingress every visitor shares one request.ip, so a per-IP
  // limit here throttled the whole site at once.
  @Get('actions/:action/network-sentiment')
  @Header('Cache-Control', 'no-store')
  readNetwork(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
  ) {
    return this.sentiment.readNetwork(action);
  }

  @Get('actions/:action/sentiment')
  @Header('Cache-Control', 'no-store')
  async read(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Req() request: Request,
  ) {
    const session = await this.sessions.require(request);
    return this.sentiment.read(action, session);
  }
}
