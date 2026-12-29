import type {
  BodyTally,
  TallyAction,
  TallyContext,
} from '../common/governance-tally.types';
import { validateCommitteeSnapshot } from '../common/committee-epoch.types';
import {
  committeeContext,
  unavailableCommittee,
} from '../governance/committee-epoch';
import {
  calculateTally,
  GOVERNANCE_ACTION_TYPES,
  lovelaceAmount,
  sharePercentage,
} from '../governance/governance-tally';
import type {
  BodyActionPoint,
  BodyTypeAverage,
  CommitteePoint,
} from './voting-bodies-analytics.types';

export type ClosedBodyAction = TallyAction & { closed_epoch: number };
const percent = (n: bigint, d: bigint): number | null =>
  d > 0n ? sharePercentage(n, d) : null;
/** Blockfrost serves Conway quantities such as committee_min_size as strings. */
function wholeNumber(value: unknown): number | null {
  const n =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** Marks a threshold that the chain did not give, for readers that must not show one. */
const defaultThreshold = (tally: BodyTally | undefined) =>
  tally?.threshold === null && tally.fallbackThreshold !== undefined
    ? { thresholdIsDefault: true as const }
    : {};

/**
 * Cast shares intentionally do not use the ledger's effective yes/no percentages.
 * Stake turnout is cast stake over cast plus the gateway tally's `not_voted`
 * stake at the action's power epoch: the active stake of the body. Inactive
 * DReps and the automatic DRep options are outside that denominator.
 */
export function bodyPoint(
  action: ClosedBodyAction,
  tally: BodyTally,
  committeeDidNotVote: number | null,
  notVoted: string | null,
): BodyActionPoint {
  const reasons: string[] = tally.availability.filter(
    (r) => r === 'parameter_update_unavailable',
  );
  let weights: (bigint | null)[];
  let turnout: number | null = null;
  let denominator: BodyActionPoint['denominator'] = 'unavailable';
  if (tally.body === 'committee') {
    const known = tally.membersSeated !== null && committeeDidNotVote !== null;
    weights = known
      ? [
          BigInt(tally.seatedYes),
          BigInt(tally.seatedNo - committeeDidNotVote),
          BigInt(tally.seatedAbstain),
        ]
      : [null, null, null];
    if (known) {
      turnout = percent(
        BigInt(tally.membersSeated - committeeDidNotVote),
        BigInt(tally.membersSeated),
      );
      denominator = 'seats';
    } else reasons.push('committee_membership_unavailable');
  } else {
    weights = [
      tally.yesStakeLovelace,
      tally.noStakeLovelace,
      tally.abstainStakeLovelace,
    ].map(lovelaceAmount);
    const absent = lovelaceAmount(notVoted);
    if (absent !== null && weights.every((w) => w !== null)) {
      turnout = percent(
        weights.reduce((n, w) => n + w, 0n),
        weights.reduce((n, w) => n + w, absent),
      );
      denominator = 'epoch_snapshot';
    } else if (tally.body === 'drep') reasons.push('drep_turnout_unavailable');
    else reasons.push('complete_pool_snapshot_unavailable');
  }
  const cast = weights.every((w) => w !== null)
    ? weights.reduce((n, w) => n + w, 0n)
    : null;
  if (cast === null) reasons.push('vote_power_unavailable');
  else if (cast === 0n) reasons.push('no_votes_cast');
  if (tally.threshold === null && action.governance_type !== 'info_action')
    reasons.push(
      ...tally.availability.filter(
        (r) =>
          r.includes('threshold') ||
          r.includes('parameter') ||
          r.includes('bootstrap') ||
          r.includes('protocol'),
      ),
    );
  return {
    actionId: action.id,
    closedEpoch: action.closed_epoch,
    type: action.governance_type ?? 'unknown',
    body: tally.body,
    yes: cast === null ? null : percent(weights[0], cast),
    no: cast === null ? null : percent(weights[1], cast),
    abstain: cast === null ? null : percent(weights[2], cast),
    turnout,
    threshold: tally.threshold ?? tally.fallbackThreshold ?? null,
    ...defaultThreshold(tally),
    denominator,
    reasons: [...new Set(reasons)],
  };
}

/** Every eligible action contributes once; missing evidence never shrinks the denominator. */
export function bodyAverages(
  actions: ClosedBodyAction[],
  points: BodyActionPoint[],
): BodyTypeAverage[] {
  const groups = new Map<string, BodyActionPoint[]>();
  for (const p of points) {
    const key = JSON.stringify([p.type, p.body]);
    const group = groups.get(key) ?? [];
    group.push(p);
    groups.set(key, group);
  }
  for (const type of GOVERNANCE_ACTION_TYPES) {
    if (actions.some((a) => a.governance_type === type)) continue;
    const tally = calculateTally(
      {
        id: 'empty-type',
        governance_type: type,
        ratified_epoch: null,
        enacted_epoch: null,
        dropped_epoch: null,
        expired_epoch: null,
      },
      [],
      {
        epoch: null,
        parameters: null,
        ...unavailableCommittee(),
        drepDistribution: null,
        poolDistribution: null,
      },
    );
    for (const body of tally.votingBodies)
      groups.set(JSON.stringify([type, body]), []);
  }
  return [...groups.entries()].map(([key, rows]) => {
    const [type, body] = JSON.parse(key) as [string, BodyActionPoint['body']];
    const average = (field: 'yes' | 'no' | 'abstain' | 'turnout') =>
      rows.length > 0 && rows.every((r) => r[field] !== null)
        ? Math.round(
            (rows.reduce((n, r) => n + r[field], 0) / rows.length) * 1_000_000,
          ) / 1_000_000
        : null;
    return {
      type,
      body,
      closedActions: actions.filter((a) => a.governance_type === type).length,
      eligibleActions: rows.length,
      votedActions: rows.length,
      sharesRecorded: rows.filter((r) => r.yes !== null).length,
      turnoutRecorded: rows.filter((r) => r.turnout !== null).length,
      yes: average('yes'),
      no: average('no'),
      abstain: average('abstain'),
      turnout: average('turnout'),
    };
  });
}

export function committeePoint(
  epoch: number,
  value: unknown,
  network: string,
  parameters: Record<string, unknown> | null,
): CommitteePoint {
  let members: CommitteePoint['members'] = null;
  const reasons: string[] = [];
  const context: TallyContext = {
    epoch,
    parameters,
    drepDistribution: null,
    poolDistribution: null,
    ...committeeContext(value, network, epoch),
  };
  try {
    const s = validateCommitteeSnapshot(value, network);
    if (s.epochNo !== epoch) throw new Error('Wrong epoch');
    const eligible = new Set(
      context.committeeMembers.filter((m) => m.eligible).map((m) => m.voter),
    );
    members = s.members
      .filter((m) => eligible.has(m.coldCredential))
      .map((m) => ({
        coldCredential: m.coldCredential,
        termEnd: m.expirationEpoch,
      }))
      .sort(
        (a, b) =>
          a.termEnd - b.termEnd ||
          a.coldCredential.localeCompare(b.coldCredential),
      );
  } catch {
    reasons.push('committee_membership_unavailable');
  }
  // Reuse the canonical committee threshold, not a second threshold formula/table.
  const tally = calculateTally(
    {
      id: 'committee-state',
      governance_type: 'new_constitution',
      ratified_epoch: null,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: null,
    },
    [],
    context,
  ).tallies.find((t) => t.body === 'committee');
  const minimumSize = wholeNumber(
    parameters?.committee_min_size ?? parameters?.committeeMinSize,
  );
  if (minimumSize === null) reasons.push('committee_minimum_size_unavailable');
  if (typeof tally?.threshold !== 'number')
    reasons.push('committee_threshold_unavailable');
  // Display falls back to the hardcoded 2/3 quorum; the reason stays recorded.
  return {
    epoch,
    seated: members?.length ?? null,
    minimumSize,
    threshold: tally?.threshold ?? tally?.fallbackThreshold ?? null,
    ...defaultThreshold(tally),
    members,
    reasons,
  };
}
