import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Body,
  Controller,
  Header,
  NotFoundException,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import {
  activeActions,
  assignments,
} from '../action-surveys/action-survey.store';
import type { SurveyAssignment } from '../action-surveys/action-surveys.contract';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { GatewayActions } from '../governance/gateway-actions';
import { feeError } from '../voting-center-fees/fees.contract';
import { VotingCenterFeesService } from '../voting-center-fees/voting-center-fees.service';
import {
  batchPlanRequest,
  batchBuildRequest,
  type BatchPlanRequest,
  type BatchBuildRequest,
} from './drep-batch.contract';
import { drepBatchIntent, type ResolvedBatchVote } from './drep-batch-intent';
import { drepVoteBytes } from './drep-batch-bytes';
import { packDrepVotes } from './drep-batch-packing';

@Controller('voting-center/drep-batch')
export class DrepBatchController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly surveys: ActionSurveysService,
    private readonly db: DataSource,
    private readonly fees: VotingCenterFeesService,
    private readonly gateway: GatewayActions,
  ) {}

  private async resolve(
    request: Request,
    input: BatchPlanRequest | BatchBuildRequest,
  ) {
    const { credential } = await this.sessions.require(request, 'drep');
    if (input.credential !== credential)
      return feeError('invalid_governance_signer', 403);
    const key = C.DRep.from_bech32(credential).to_key_hash();
    if (!key) return feeError('invalid_governance_signer', 403);
    const epoch = await this.surveys.currentEpoch();
    const requested: (BatchPlanRequest['votes'][number] & {
      survey?: BatchBuildRequest['votes'][number]['survey'];
    })[] = input.votes;
    const wanted = new Set(requested.map(({ action }) => action));
    const deadlines = new Map<string, number>();
    const surveys = await this.db.transaction(
      'REPEATABLE READ',
      async (db): Promise<Map<string, SurveyAssignment | null>> => {
        const actions = (await activeActions(db, this.gateway, epoch)).filter(
          ({ ref }) => wanted.has(ref),
        );
        for (const action of actions) deadlines.set(action.ref, action.expiry);
        const picked = await assignments(db, actions);
        return new Map(actions.map(({ ref }, i) => [ref, picked[i].drep]));
      },
    );
    const votes = [...requested]
      .sort(
        (a, b) =>
          (deadlines.get(a.action) ?? 0) - (deadlines.get(b.action) ?? 0) ||
          a.action.localeCompare(b.action),
      )
      .map(
        ({
          survey: reviewed,
          ...vote
        }): ResolvedBatchVote & { includeSurvey: boolean } => {
          const assigned = surveys.get(vote.action);
          if (assigned === undefined)
            throw new NotFoundException('Action is not open for voting');
          const survey = vote.includeSurvey ? assigned : null;
          if (
            reviewed !== undefined &&
            (reviewed?.txHash !== survey?.txHash ||
              reviewed?.index !== survey?.index ||
              reviewed?.source !== survey?.source)
          )
            return feeError('vote_survey_changed', 409);
          return { ...vote, survey };
        },
      );
    return { key, votes };
  }

  @Post('plan')
  @Header('Cache-Control', 'no-store')
  async plan(
    @Body(new ZodValidationPipe(batchPlanRequest)) input: BatchPlanRequest,
    @Req() request: Request,
  ) {
    const { key, votes } = await this.resolve(request, input);
    const { measure, remaining } = await this.fees.prepareBuild(
      request,
      'drep',
      input.fee,
      true,
    );
    const groups = packDrepVotes(votes, (candidate) => {
      const { size, maxTxSize, feeLovelace } = measure(
        drepBatchIntent(key, candidate),
      );
      return { size, maxTxSize, feeLovelace };
    });
    if (remaining !== undefined && groups.length > remaining)
      return feeError('sponsorship_limit_reached', 409);
    return {
      groups: groups.map((group) => {
        const voteBytes = group.votes.map((vote) => drepVoteBytes(key, vote));
        return {
          ...group,
          voteBytes,
          overheadBytes: group.size - voteBytes.reduce((a, b) => a + b, 0),
          votes: group.votes.map(({ survey, ...vote }) => ({
            ...vote,
            survey: survey && {
              txHash: survey.txHash,
              index: survey.index,
              source: survey.source,
            },
          })),
        };
      }),
    };
  }

  @Post('build')
  @Header('Cache-Control', 'no-store')
  async build(
    @Body(new ZodValidationPipe(batchBuildRequest)) input: BatchBuildRequest,
    @Req() request: Request,
  ) {
    const { key, votes } = await this.resolve(request, input);
    const { measure, save } = await this.fees.prepareBuild(
      request,
      'drep',
      input.fee,
      true,
    );
    return save(measure(drepBatchIntent(key, votes)));
  }
}
