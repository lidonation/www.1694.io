import {
  Controller,
  Get,
  Header,
  Param,
  Req,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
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

  private readonly reads = new Map<string, number>();
  private windowEnd = 0;
  private total = 0;

  @Get('actions/:action/network-sentiment')
  @Header('Cache-Control', 'no-store')
  readNetwork(
    @Req() request: Request,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
  ) {
    const now = Date.now();
    if (now >= this.windowEnd) {
      this.windowEnd = now + 60_000;
      this.reads.clear();
      this.total = 0;
    }
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const count = this.reads.get(ip) ?? 0;
    if (count >= 60 || this.total >= 1200)
      throw new HttpException(
        'Too many sentiment requests',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    this.reads.set(ip, count + 1);
    this.total++;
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
