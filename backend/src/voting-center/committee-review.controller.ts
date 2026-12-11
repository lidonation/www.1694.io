import { Controller, Get, Header, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import type { CommitteeReview } from './committee-review.contract';
import { CommitteeReviewService } from './committee-review.service';

@Controller('voting-center')
export class CommitteeReviewController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly review: CommitteeReviewService,
  ) {}

  @Get('actions/:action/committee-review')
  @Header('Cache-Control', 'no-store')
  async read(
    @Param('action', new ZodValidationPipe(actionRef)) ref: string,
    @Req() request: Request,
  ): Promise<CommitteeReview> {
    const { credential } = await this.sessions.require(request, 'committee');
    return this.review.read(ref, credential);
  }
}
