import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { requestedVotingRole } from '../auth/governance-session.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import {
  surveyAnswerProgress,
  type SurveyAnswerProgress,
} from './survey-answer-progress.contract';
import { SurveyAnswerProgressService } from './survey-answer-progress.service';
import { surveyIndex, surveyTx } from './surveys-read.contract';

const reference = z.object({ tx: surveyTx, index: surveyIndex });
type Reference = z.infer<typeof reference>;
const params = new ZodValidationPipe(reference);

/** Unsubmitted answers belong to the verified governance identity the request names. */
@Controller('surveys/:tx/:index/answer-progress')
export class SurveyAnswerProgressController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly progress: SurveyAnswerProgressService,
  ) {}

  private async identity(request: Request) {
    const identity = await this.sessions.require(
      request,
      requestedVotingRole(request.query?.role),
    );
    if (request.query?.credential !== identity.credential)
      throw new ForbiddenException('Governance identity changed');
    return { role: identity.role, credential: identity.credential };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async read(@Param(params) { tx, index }: Reference, @Req() request: Request) {
    return {
      progress: await this.progress.read(
        await this.identity(request),
        tx,
        index,
      ),
    };
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  async save(
    @Param(params) { tx, index }: Reference,
    @Body(new ZodValidationPipe(surveyAnswerProgress))
    value: SurveyAnswerProgress,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    return { progress: await this.progress.save(identity, tx, index, value) };
  }

  @Delete()
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param(params) { tx, index }: Reference,
    @Req() request: Request,
  ) {
    await this.progress.remove(await this.identity(request), tx, index);
  }
}
