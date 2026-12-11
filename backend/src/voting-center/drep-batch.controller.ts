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
import {
  inputRef,
  transactionInputRefs,
} from '../voting-center-fees/fee-transaction';
import {
  feeError,
  feeErrorCode,
  type FeeDraft,
} from '../voting-center-fees/fees.contract';
import { VotingCenterFeesService } from '../voting-center-fees/voting-center-fees.service';
import {
  ballotBuildRequest,
  type BallotBuildRequest,
  batchPlanRequest,
  batchBuildRequest,
  type BatchPlanRequest,
  type BatchBuildRequest,
} from './drep-batch.contract';
import { drepBatchIntent, type ResolvedBatchVote } from './drep-batch-intent';
import { drepVoteBytes } from './drep-batch-bytes';
import { packDrepPrefix, packDrepVotes } from './drep-batch-packing';

type WalletChange = { input: C.TransactionUnspentOutput; group: number };

/** The last output paid back to the wallet, spendable before confirmation. */
function walletChange(
  tx: C.FixedTransaction,
  walletAddress: C.Address,
  group: number,
): WalletChange | undefined {
  const outputs = tx.body().outputs();
  for (let i = outputs.len() - 1; i >= 0; i--) {
    const output = outputs.get(i);
    if (output.address().to_hex() !== walletAddress.to_hex()) continue;
    return {
      input: C.TransactionUnspentOutput.new(
        C.TransactionInput.new(tx.transaction_hash(), i),
        output,
      ),
      group,
    };
  }
  return undefined;
}

function presentGroup<V extends ResolvedBatchVote>(
  key: C.Ed25519KeyHash,
  group: { size: number; votes: V[] },
) {
  const voteBytes = group.votes.map((vote) => drepVoteBytes(key, vote));
  return {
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
}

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
      groups: groups.map((group) => ({
        ...group,
        ...presentGroup(key, group),
      })),
    };
  }

  @Post('build-ballot')
  @Header('Cache-Control', 'no-store')
  async buildBallot(
    @Body(new ZodValidationPipe(ballotBuildRequest)) input: BallotBuildRequest,
    @Req() request: Request,
  ) {
    const { key, votes } = await this.resolve(request, input);
    const { used, limit, available } = await this.fees.sponsorship(
      request,
      'drep',
    );
    const remaining = limit - used;
    if (input.fee.mode === 'sponsored' && remaining > 0 && !available)
      return feeError('sponsorship_unavailable', 409);

    const funding = new Map<
      string,
      Awaited<ReturnType<VotingCenterFeesService['prepareBuild']>>
    >();
    const excluded = new Set<string>();
    const groups: (ReturnType<
      typeof presentGroup<ResolvedBatchVote & { includeSurvey: boolean }>
    > & {
      draft: FeeDraft;
      waitsFor?: number;
      size: number;
      maxTxSize: number;
      feeLovelace: string;
    })[] = [];
    let previousChange: WalletChange | undefined;
    for (let start = 0; start < votes.length;) {
      // Sponsorship is spent per transaction; later groups fall back to self-pay.
      const mode =
        input.fee.mode === 'sponsored' && groups.length < remaining
          ? 'sponsored'
          : 'self-pay';
      const donationLovelace =
        groups.length === 0 ? input.fee.donationLovelace : undefined;
      const fundingKey = `${mode}:${donationLovelace ?? ''}`;
      let builder = funding.get(fundingKey);
      if (!builder) {
        builder = await this.fees.prepareBuild(
          request,
          'drep',
          {
            mode,
            donationLovelace,
            wallet:
              mode === 'self-pay' || donationLovelace
                ? input.fee.wallet
                : undefined,
          },
          true,
        );
        funding.set(fundingKey, builder);
      }
      const { measure, save, walletAddress } = builder;
      const pack = (change?: C.TransactionUnspentOutput) =>
        packDrepPrefix(votes, start, (candidate) =>
          measure(drepBatchIntent(key, candidate), { excluded, change }),
        );
      let group: ReturnType<typeof pack>;
      let dependency: WalletChange | undefined;
      try {
        group = pack();
      } catch (error) {
        // Separate wallet inputs ran out: spend the predecessor's unconfirmed change.
        if (
          mode !== 'self-pay' ||
          !previousChange ||
          feeErrorCode(error) !== 'wallet_funding_insufficient'
        )
          throw error;
        group = pack(previousChange.input);
        dependency = previousChange;
      }
      const tx = C.FixedTransaction.from_hex(group.unsignedTx);
      const spent = transactionInputRefs(tx);
      for (const ref of spent) excluded.add(ref);
      if (dependency && !spent.includes(inputRef(dependency.input.input())))
        dependency = undefined;
      if (mode === 'self-pay') previousChange = undefined;
      if (walletAddress)
        previousChange =
          walletChange(tx, walletAddress, groups.length) ?? previousChange;
      const draft = await save(group, dependency?.input);
      groups.push({
        draft,
        waitsFor: dependency?.group,
        size: group.size,
        maxTxSize: group.maxTxSize,
        feeLovelace: draft.feeLovelace,
        ...presentGroup(key, group),
      });
      start += group.votes.length;
    }
    return { groups, remaining };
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
