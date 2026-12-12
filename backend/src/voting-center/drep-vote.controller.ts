import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { actionRef } from '../action-surveys/action-surveys.contract';
import {
  activeActions,
  assignments,
} from '../action-surveys/action-survey.store';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { GatewayActions } from '../governance/gateway-actions';
import { ZodValidationPipe } from '../common/validation';
import { VotingCenterFeesService } from '../voting-center-fees/voting-center-fees.service';
import { feeError } from '../voting-center-fees/fees.contract';
import { voteDraftRequest, type VoteDraftRequest } from './drep-vote.contract';
import { drepVoteIntent } from './drep-vote-intent';

@Controller('voting-center/actions')
export class DrepVoteController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly surveys: ActionSurveysService,
    private readonly db: DataSource,
    private readonly fees: VotingCenterFeesService,
    private readonly gateway: GatewayActions,
  ) {}

  private async surveyFor(action: string) {
    const epoch = await this.surveys.currentEpoch();
    return this.db.transaction('REPEATABLE READ', async (db) => {
      const [found] = await activeActions(db, this.gateway, epoch, action);
      if (!found) throw new NotFoundException('Action is not open for voting');
      const [picked] = await assignments(db, [found]);
      return picked.drep;
    });
  }

  @Get(':action/vote')
  @Header('Cache-Control', 'no-store')
  async review(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Req() request: Request,
  ) {
    const [survey, sponsorship] = await Promise.all([
      this.sessions.require(request, 'drep').then(() => this.surveyFor(action)),
      this.fees.sponsorship(request, 'drep'),
    ]);
    return {
      survey: survey
        ? { txHash: survey.txHash, index: survey.index, source: survey.source }
        : null,
      sponsorship,
    };
  }

  @Post(':action/vote')
  @Header('Cache-Control', 'no-store')
  async build(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(voteDraftRequest)) input: VoteDraftRequest,
    @Req() request: Request,
  ) {
    const { credential } = await this.sessions.require(request, 'drep');
    if (credential !== input.credential)
      return feeError('invalid_governance_signer', 403);
    const key = C.DRep.from_bech32(credential).to_key_hash();
    if (!key) return feeError('invalid_governance_signer', 403);
    const survey = await this.surveyFor(action);
    if (
      input.survey &&
      (!survey ||
        input.survey.txHash !== survey.txHash ||
        input.survey.index !== survey.index ||
        input.survey.source !== survey.source)
    )
      return feeError('vote_survey_changed', 409);
    return this.fees.build(
      request,
      drepVoteIntent(
        key,
        action,
        input.choice,
        input.rationale,
        input.survey ? survey : null,
      ),
      input.fee,
    );
  }
}
