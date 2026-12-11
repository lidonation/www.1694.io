import { bech32 } from 'bech32';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  activeActions,
  assignments,
  isOpen,
} from '../action-surveys/action-survey.store';
import { ActionSurveysService } from '../action-surveys/action-surveys.service';
import type { SurveyAssignment } from '../action-surveys/action-surveys.contract';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayActions } from '../governance/gateway-actions';
import { drepIdAliases } from '../governance/timeline-aliases';
import {
  CHOICES,
  type ActionReview,
  type Choice,
  type DrepQueue,
  type QueueAction,
} from './drep-queue.contract';
import { chainStatus, tally } from './sentiment';
import {
  actionFacts,
  stakeholderAnswers,
  surveyTitle,
  type AnswerRow,
} from './drep-queue.store';
import {
  delegatedOf,
  drepSummary,
  drepVotes,
  latestTreasury,
  type VoteRow,
} from './drep-queue.chain';

/** A chain position: slot, transaction index, then response index. */
type Position = [bigint, number, number];
function before(a: Position, b: Position) {
  if (a[0] !== b[0]) return a[0] < b[0];
  if (a[1] !== b[1]) return a[1] < b[1];
  return a[2] <= b[2];
}

/** Where the vote sits on chain; null when either part is unknown. */
function votePosition(vote: VoteRow | undefined): Position | null {
  if (!vote || vote.slot === null) return null;
  // -1 puts every answer in the vote's own transaction after the vote. The
  // gateway does not give the vote's transaction index, so an unknown one
  // places the vote after every other answer in its block.
  return [BigInt(vote.slot), vote.tx_index ?? Number.MAX_SAFE_INTEGER, -1];
}

function choiceOf(survey: SurveyAssignment, option: number): Choice | null {
  return CHOICES.find((choice) => survey.options[choice] === option) ?? null;
}

@Injectable()
export class DrepQueueService {
  constructor(
    private readonly db: DataSource,
    private readonly surveys: ActionSurveysService,
    private readonly signer: CardanoSignerService,
    private readonly gateway: GatewayActions,
    private readonly chain: BlockfrostService,
  ) {}

  /** CIP-19 reward address: header 0xe0 (key) or 0xf0 (script) with the network id, then the hash. */
  private stakeAddress(kind: 0 | 1, hash: string) {
    const network = this.signer.configuredNetworkId();
    const bytes = Buffer.concat([
      Buffer.from([(kind === 0 ? 0xe0 : 0xf0) | network]),
      Buffer.from(hash, 'hex'),
    ]);
    return bech32.encode(
      network === 1 ? 'stake' : 'stake_test',
      bech32.toWords(bytes),
      1000,
    );
  }

  /** Each action's survey answers from the DRep's current delegators, keyed by stake address. */
  private async delegatorAnswers(
    db: EntityManager,
    aliases: string[],
    surveys: SurveyAssignment[],
  ) {
    const unique = [
      ...new Map(surveys.map((s) => [`${s.txHash}#${s.index}`, s])).values(),
    ];
    const rows = await stakeholderAnswers(db, unique);
    const addressed = rows.map((row) => ({
      ...row,
      address: this.stakeAddress(row.credential_kind, row.credential_hash),
    }));
    const delegated = await delegatedOf(this.chain, aliases, [
      ...new Set(addressed.map((row) => row.address)),
    ]);
    const bySurvey = new Map<string, (AnswerRow & { address: string })[]>();
    for (const row of addressed) {
      if (!delegated.has(row.address)) continue;
      const list = bySurvey.get(row.survey);
      if (list) list.push(row);
      else bySurvey.set(row.survey, [row]);
    }
    return bySurvey;
  }

  private signals(
    survey: SurveyAssignment | null,
    rows: (AnswerRow & { address: string })[],
    vote: VoteRow | undefined,
  ) {
    const newest = (upTo?: Position) => {
      const latest = new Map<string, Choice>();
      for (const row of rows) {
        const at: Position = [
          BigInt(row.slot),
          row.tx_index,
          row.response_index,
        ];
        if (upTo && !before(at, upTo)) continue;
        const choice = survey && choiceOf(survey, row.option);
        if (choice) latest.set(row.address, choice);
        else latest.delete(row.address);
      }
      return tally([...latest.values()]);
    };
    const now = newest();
    const position = votePosition(vote);
    return {
      now,
      status: chainStatus(
        vote ? { choice: vote.vote } : null,
        position ? newest(position) : null,
        now,
      ),
    };
  }

  private async read(
    db: EntityManager,
    credential: string,
    epoch: number,
    ref?: string,
  ) {
    const aliases = drepIdAliases(credential);
    const actions = await activeActions(db, this.gateway, epoch, ref);
    const picked = (await assignments(db, actions)).map((a) => a.stakeholder);
    const [facts, votes, answers] = await Promise.all([
      actionFacts(
        this.gateway,
        actions.map((action) => action.ref),
        epoch,
        { withdrawals: ref !== undefined },
      ),
      drepVotes(
        this.chain,
        credential,
        actions.map((action) => action.ref),
      ),
      this.delegatorAnswers(
        db,
        aliases,
        picked.filter((survey): survey is SurveyAssignment => !!survey),
      ),
    ]);
    const rows = actions.map((action, i) => {
      const survey = picked[i] ?? null;
      const vote = votes.get(action.ref);
      const fact = facts.get(action.ref);
      const { now, status } = this.signals(
        survey,
        survey ? (answers.get(`${survey.txHash}#${survey.index}`) ?? []) : [],
        vote,
      );
      const row: QueueAction = {
        action: action.ref,
        title: fact?.title ?? null,
        type: fact?.type ?? null,
        submittedAt: fact?.submittedAt ?? null,
        expiryEpoch: action.expiry,
        closesAt: fact?.closesAt ?? null,
        signals: now,
        vote: vote
          ? {
              choice: vote.vote,
              txHash: vote.tx_hash,
              epoch: vote.epoch,
              castAt: vote.cast_at,
            }
          : null,
        status,
      };
      return { row, survey, withdrawal: fact?.withdrawalLovelace ?? null };
    });
    rows.sort(
      (a, b) =>
        a.row.expiryEpoch - b.row.expiryEpoch ||
        (a.row.submittedAt ?? '').localeCompare(b.row.submittedAt ?? '') ||
        a.row.action.localeCompare(b.row.action),
    );
    return { rows };
  }

  async queue(credential: string): Promise<DrepQueue> {
    const epoch = await this.surveys.currentEpoch();
    return this.db.transaction('REPEATABLE READ', async (db) => {
      const { rows } = await this.read(db, credential, epoch);
      const summary = await drepSummary(this.chain, credential);
      return {
        drep: {
          id: credential,
          name: summary.name,
          delegators: null,
          stakeLovelace: summary.stake,
        },
        epoch,
        actions: rows.map(({ row }) => row),
      };
    });
  }

  /** Write guard: the action is still open, without the review's survey, vote and treasury reads. */
  async assertOpen(ref: string): Promise<void> {
    const [epoch, found] = await Promise.all([
      this.surveys.currentEpoch(),
      this.gateway.findWithPoint(ref),
    ]);
    if (!found || !isOpen(found.action, epoch))
      throw new NotFoundException('Action is not open for voting');
  }

  async review(credential: string, ref: string): Promise<ActionReview> {
    const epoch = await this.surveys.currentEpoch();
    return this.db.transaction('REPEATABLE READ', async (db) => {
      const {
        rows: [found],
      } = await this.read(db, credential, epoch, ref);
      if (!found) throw new NotFoundException('Action is not open for voting');
      const { row, survey, withdrawal } = found;
      const definition =
        survey && (await surveyTitle(db, survey.txHash, survey.index));
      const treasury =
        withdrawal === null ? null : await latestTreasury(this.chain, epoch);
      return {
        ...row,
        survey: survey
          ? {
              txHash: survey.txHash,
              index: survey.index,
              source: survey.source,
              title: definition?.title ?? null,
              endEpoch: definition?.end_epoch ?? row.expiryEpoch,
            }
          : null,
        treasury:
          withdrawal === null
            ? null
            : {
                withdrawalLovelace: withdrawal,
                treasuryLovelace: treasury?.treasury ?? null,
                treasuryEpoch: treasury?.epoch ?? null,
              },
      };
    });
  }
}
