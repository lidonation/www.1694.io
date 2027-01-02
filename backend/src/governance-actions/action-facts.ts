import { BadRequestException, NotFoundException } from '@nestjs/common';
import { committeeMemberName } from 'src/governance/committee-roster';
import type { BodyTally } from 'src/common/governance-tally.types';
import type { GatewayActions } from 'src/governance/gateway-actions';
import type { GovernanceService } from 'src/governance/governance.service';
import type { TallyEnvelope } from 'src/governance/governance-tally-source';
import {
  canonicalActionId,
  resolveActionId,
} from 'src/proposals/proposal-votes.service';
import { readActionRecord } from './action-record';
import { actionFreshness, isoDate } from './governance-action-freshness';
import type { IndexedAction } from './governance-action-record.sql';
import type {
  EpochPoint,
  GovernanceActionRecord,
} from './governance-action-record.types';

export interface FoundAction {
  /** `<tx hash>#<index>` */
  ref: string;
  action: IndexedAction;
  chainEpoch: number | null;
}

/** The action an ID names, or a 404. */
export async function findAction(
  input: string,
  governance: Pick<GovernanceService, 'getChainEpoch'>,
  gateway: GatewayActions,
): Promise<FoundAction> {
  let ref: string;
  try {
    ref = resolveActionId(input);
  } catch (error) {
    if (error instanceof BadRequestException)
      throw new NotFoundException('Governance action not found');
    throw error;
  }
  const chainEpoch = await governance.getChainEpoch();
  const action = await readActionRecord(gateway, ref, chainEpoch);
  if (!action) throw new NotFoundException('Governance action not found');
  return { ref, action, chainEpoch };
}

/**
 * What the chain and the author say about an action. The site's record adds what
 * 1694.io knows about it, and the public API picks from this.
 * `tally` is null when the votes could not be read.
 */
export function actionFacts(
  { ref, action, chainEpoch }: FoundAction,
  tally: TallyEnvelope | null | undefined,
) {
  const lifecycle = actionLifecycle(action, chainEpoch);
  return {
    id: canonicalActionId(ref),
    title: action.title,
    type: action.type,
    status: action.status,
    submissionEpoch: lifecycle.submission.epoch,
    expirationEpoch: action.expiration_epoch,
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
    anchor: {
      url: action.anchor_url,
      hash: action.anchor_hash,
      state: action.anchor_state,
      abstract: action.abstract,
      motivation: action.motivation,
      rationale: action.rationale,
    },
    ...actionFreshness(action, chainEpoch),
  } satisfies Partial<GovernanceActionRecord>;
}

/** An epoch of the action's life, with the date it starts or ends. */
export function epochPoint(
  action: Pick<IndexedAction, 'boundaries'>,
  epoch: number | null,
  edge: 'start' | 'end' = 'start',
): EpochPoint | null {
  return epoch === null
    ? null
    : {
        epoch,
        date: isoDate(
          action.boundaries.find((e) => e.epoch === epoch)?.[edge] ?? null,
        ),
      };
}

function actionLifecycle(
  action: IndexedAction,
  chainEpoch: number | null,
): GovernanceActionRecord['lifecycle'] {
  const point = (epoch: number | null, edge?: 'start' | 'end') =>
    epochPoint(action, epoch, edge);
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

/** Set on a tally when the committee or the epoch's rules could not be read. */
const UNREAD = [
  'committee_membership_unavailable',
  'protocol_version_unavailable',
];
export const isWholeTally = ({ tallies }: Pick<TallyEnvelope, 'tallies'>) =>
  !tallies.some(({ availability }) =>
    availability.some((reason) => UNREAD.includes(reason)),
  );

/**
 * Ballots of each body next to its result. The ballots leave out committee members
 * who no longer had a seat, as the site does; the result counts them.
 */
export const bodyVotes = (tally: TallyEnvelope) =>
  tally.tallies.map((result) => {
    const votes = castVotes(result, tally);
    return {
      body: votes.body,
      yes: votes.yes,
      no: votes.no,
      abstain: votes.abstain,
      didNotVote: votes.didNotVote,
      yesLovelace: votes.yesStakeLovelace,
      noLovelace: votes.noStakeLovelace,
      abstainLovelace: votes.abstainStakeLovelace,
      didNotVoteLovelace: votes.didNotVoteStakeLovelace,
      yesPercent: result.yesPercentage,
      thresholdPercent: result.threshold,
    };
  });
export type BodyVotes = ReturnType<typeof bodyVotes>[number];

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
