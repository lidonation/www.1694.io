import { committeeMemberName } from 'src/governance/committee-roster';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { ConfigService } from '@nestjs/config';
import { readActionEntity } from '../entity-registry/entity-attribution.reader';
import {
  catalystGroupsFor,
  hasCatalystProposals,
} from '../entity-registry/catalyst-groups';
import {
  Inject,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { GovernanceService } from 'src/governance/governance.service';
import {
  canonicalActionId,
  resolveActionId,
} from 'src/proposals/proposal-votes.service';
import { actionFreshness, isoDate } from './governance-action-freshness';
import { readActionTracking } from '../treasury-matches/action-tracking.reader';
import { actionTreasury, readActionFunding } from './governance-action-funding';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import { ActionForceService } from './action-force.service';
import type { IndexedAction } from './governance-action-record.sql';
import { readActionRecord } from './action-record';
import { isMainnetNetChangeLimitAction } from './net-change-limit-actions';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import type { GovernanceActionRecord } from './governance-action-record.types';
import type { BodyTally } from 'src/common/governance-tally.types';
import type { TallyEnvelope } from 'src/governance/governance-tally-source';

@Injectable()
export class GovernanceActionRecordService {
  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly config: ConfigService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly forces: ActionForceService,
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

    const network = this.config.get<string>('CARDANO_NETWORK');
    const [tallies, funding, entity, turnout, force, tracking, contracts] =
      await Promise.all([
        this.votes.tallies([action.id], {
          includeCommitteeNonVoters: true,
          includeUnavailable: true,
        }),
        readActionFunding(this.db, ref),
        readActionEntity(this.db, network, ref),
        this.runtime.isEnabled('action-turnout-source')
          ? this.votes.turnout(action).catch(() => null)
          : null,
        action.status === 'enacted' ? this.forces.read(ref) : null,
        action.status === 'enacted' && action.type === 'treasury-withdrawal'
          ? readActionTracking(this.db, network, ref)
          : null,
        network === 'mainnet' &&
        action.status === 'enacted' &&
        action.type === 'treasury-withdrawal'
          ? readTreasuryRecord(this.db, [ref])
          : null,
      ]);
    const tally = tallies.get(action.id);
    const lifecycle = actionLifecycle(action, chainEpoch);
    return {
      id: canonicalActionId(ref),
      title: action.title,
      type: action.type,
      status: action.status,
      isMandate: funding.origin.mandates.length > 0,
      ...(action.type === 'info' &&
      network === 'mainnet' &&
      isMainnetNetChangeLimitAction(ref)
        ? { isNetChangeLimit: true }
        : {}),
      submissionEpoch: lifecycle.submission.epoch,
      expirationEpoch: action.expiration_epoch,
      submissionDate: lifecycle.submission.date,
      lifecycle,
      force,
      votes: tally
        ? {
            tallies: tally.tallies,
            votingBodies: tally.votingBodies,
            evaluationEpoch: tally.evaluationEpoch,
            tallyState: tally.tallyState,
            bootstrapPhase: tally.bootstrapPhase,
            securityRelevant: tally.securityRelevant,
            cast: tally.tallies.map((body) => castVotes(body, tally)),
          }
        : {
            tallies: [],
            votingBodies: [],
            evaluationEpoch: null,
            tallyState: tally === null ? 'unavailable' : 'unknown',
            bootstrapPhase: null,
            securityRelevant: null,
            cast: [],
          },
      ...(turnout ? { turnout } : {}),
      treasury: actionTreasury(action, contracts, network, tracking),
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
        entity: entity && {
          ...entity,
          catalystGroup: catalystGroupsFor(entity.slug)[0]?.slug ?? null,
          hasCatalystProposals: hasCatalystProposals(entity.slug),
        },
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

/** Ballot counts and snapshot stake, separate from the ledger's approval ratio. */
function castVotes(
  row: BodyTally,
  { committeeDidNotVote, committeeNonVoters, notVoted }: TallyEnvelope,
): GovernanceActionRecord['votes']['cast'][number] {
  const { body, yes, no, abstain, seatedYes, seatedNo, seatedAbstain } = row;
  if (body !== 'committee')
    return {
      body,
      yes,
      no,
      abstain,
      didNotVote: notVoted?.[body].count ?? null,
      yesStakeLovelace: row.yesStakeLovelace,
      noStakeLovelace: row.noStakeLovelace,
      abstainStakeLovelace: row.abstainStakeLovelace,
      didNotVoteStakeLovelace: notVoted?.[body].lovelace ?? null,
    };
  const countOnly = {
    body,
    yesStakeLovelace: null,
    noStakeLovelace: null,
    abstainStakeLovelace: null,
    didNotVoteStakeLovelace: null,
  };
  // When seating is known, all four counts partition the same set of seats.
  if (
    committeeDidNotVote === null ||
    committeeDidNotVote === undefined ||
    seatedYes === null ||
    seatedNo === null ||
    seatedAbstain === null
  )
    return { ...countOnly, yes, no, abstain, didNotVote: null };
  return {
    ...countOnly,
    yes: seatedYes,
    no: seatedNo - committeeDidNotVote,
    abstain: seatedAbstain,
    didNotVote: committeeDidNotVote,
    ...(committeeNonVoters
      ? {
          didNotVoteMembers: committeeNonVoters.map(
            (cold) => committeeMemberName(cold) ?? cold,
          ),
        }
      : {}),
  };
}
