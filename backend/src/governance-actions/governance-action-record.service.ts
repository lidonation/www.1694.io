import { ConfigService } from '@nestjs/config';
import { readActionEntity } from '../entity-registry/entity-attribution.reader';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import { GovernanceService } from 'src/governance/governance.service';
import {
  canonicalActionId,
  resolveActionId,
} from 'src/proposals/proposal-votes.service';
import { actionFreshness, isoDate } from './governance-action-freshness';
import { actionTreasury, readActionFunding } from './governance-action-funding';
import type { IndexedAction } from './governance-action-record.sql';
import { readActionRecord } from './action-record';
import { GatewayActions } from 'src/governance/gateway-actions';
import type { GovernanceActionRecord } from './governance-action-record.types';
import type { BodyTally } from 'src/common/governance-tally.types';

@Injectable()
export class GovernanceActionRecordService {
  private readonly logger = new Logger(GovernanceActionRecordService.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
    private readonly gateway: GatewayActions,
  ) {}

  async read(input: string): Promise<GovernanceActionRecord> {
    let ref: string;
    try {
      ref = resolveActionId(input);
    } catch (error) {
      if (error instanceof BadRequestException)
        throw new NotFoundException('Governance action not found');
      throw error;
    }
    const chainEpoch = await this.governance.getChainEpoch();
    const action = await readActionRecord(this.gateway, ref, chainEpoch);
    if (!action) throw new NotFoundException('Governance action not found');

    const [tallies, funding, entity] = await Promise.all([
      loadGovernanceTallies(this.db, this.chain, [action.id], {
        includeCommitteeNonVoters: true,
      }),
      readActionFunding(this.db, ref),
      readActionEntity(
        this.db,
        this.config.get<string>('CARDANO_NETWORK'),
        ref,
      ),
    ]);
    const tally = tallies.get(action.id);
    if (!tally)
      this.logger.warn(`No tally yet for governance action ${action.id}`);
    const lifecycle = actionLifecycle(action, chainEpoch);
    return {
      id: canonicalActionId(ref),
      title: action.title,
      type: action.type,
      status: action.status,
      isMandate: funding.origin.mandates.length > 0,
      submissionEpoch: lifecycle.submission.epoch,
      submissionDate: lifecycle.submission.date,
      lifecycle,
      votes: tally
        ? {
            tallies: tally.tallies,
            votingBodies: tally.votingBodies,
            evaluationEpoch: tally.evaluationEpoch,
            tallyState: tally.tallyState,
            bootstrapPhase: tally.bootstrapPhase,
            securityRelevant: tally.securityRelevant,
            cast: tally.tallies.map((body) =>
              castVotes(body, tally.committeeDidNotVote),
            ),
          }
        : {
            tallies: [],
            votingBodies: [],
            evaluationEpoch: null,
            tallyState: 'unknown',
            bootstrapPhase: null,
            securityRelevant: null,
            cast: [],
          },
      treasury: actionTreasury(action, funding.proposals),
      origin: funding.origin,
      anchor: {
        url: action.anchor_url,
        hash: action.anchor_hash,
        state: action.anchor_state,
        abstract: action.abstract,
        motivation: action.motivation,
        rationale: action.rationale,
      },
      identity: {
        txHash: action.tx_hash,
        certIndex: action.cert_index,
        depositLovelace: action.deposit_lovelace,
        depositState: depositState(action),
        depositReturnAddress: action.return_stake_address,
        entity,
      },
      ...actionFreshness(action, chainEpoch),
    };
  }
}

function actionLifecycle(
  action: IndexedAction,
  chainEpoch: number | null,
): GovernanceActionRecord['lifecycle'] {
  const point = (epoch: number | null, edge: 'start' | 'end' = 'start') =>
    epoch === null
      ? null
      : {
          epoch,
          date: isoDate(
            action.boundaries.find((e) => e.epoch === epoch)?.[edge] ?? null,
          ),
        };
  const expiration = point(action.expiration_epoch, 'end');
  const epochsLeft =
    chainEpoch === null || expiration === null
      ? null
      : expiration.epoch - chainEpoch + 1;
  const ratification = point(action.ratified_epoch);
  const expiry =
    action.status === 'expired'
      ? (point(action.expired_epoch) ?? expiration)
      : null;
  let votingCloses = null;
  if (action.status === 'ratified' || action.status === 'enacted') {
    votingCloses =
      expiration && ratification && expiration.epoch < ratification.epoch
        ? expiration
        : ratification;
  } else if (action.status === 'expired') {
    votingCloses =
      expiration && expiry && expiration.epoch < expiry.epoch
        ? expiration
        : expiry;
  }
  return {
    submission: {
      epoch: action.submission_epoch,
      date: isoDate(action.block_time),
    },
    votingCloses,
    ratification,
    enactment: point(action.enacted_epoch),
    expiry,
    drop: action.status === 'dropped' ? point(action.dropped_epoch) : null,
    votingDeadline:
      action.status === 'voting' && expiration
        ? {
            ...expiration,
            epochsLeft,
          }
        : null,
    expectedEnactment:
      action.status === 'ratified' && ratification
        ? point(ratification.epoch + 1)
        : null,
  };
}

function depositState(
  action: IndexedAction,
): GovernanceActionRecord['identity']['depositState'] {
  if (action.deposit_lovelace === null) return 'unknown';
  if (action.status === 'voting' || action.status === 'ratified') return 'held';
  if (action.status === 'expired' && action.expired_epoch === null)
    return 'unknown';
  return 'released';
}

/** Committee counts are seated members only, so they add up to the seats with the non-voters. */
function castVotes(
  { body, yes, no, abstain, seatedYes, seatedNo, seatedAbstain }: BodyTally,
  committeeDidNotVote: number | null | undefined,
): GovernanceActionRecord['votes']['cast'][number] {
  if (body !== 'committee') return { body, yes, no, abstain, didNotVote: null };
  if (
    committeeDidNotVote === null ||
    committeeDidNotVote === undefined ||
    seatedYes === null ||
    seatedNo === null ||
    seatedAbstain === null
  )
    return { body, yes, no, abstain, didNotVote: null };
  return {
    body,
    yes: seatedYes,
    no: seatedNo - committeeDidNotVote,
    abstain: seatedAbstain,
    didNotVote: committeeDidNotVote,
  };
}
