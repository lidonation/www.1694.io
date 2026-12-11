import type { CommitteeEpochSnapshot } from '../common/committee-epoch.types';
import { hotCredentialAliases } from '../governance/committee-gateway';
import type { GatewayVote } from '../governance/gateway-votes';
import { bodyMayVote } from '../governance/governance-tally';
import type {
  CommitteeReview,
  CommitteeReviewThreshold,
} from './committee-review.contract';

type ChainVote = Pick<
  GatewayVote,
  | 'voter'
  | 'vote'
  | 'epoch'
  | 'counted'
  | 'voted_at'
  | 'anchor_url'
  | 'anchor_hash'
>;

function wholeNumber(value: unknown): number | null {
  const n =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function thresholdFor(
  snapshot: CommitteeEpochSnapshot,
  type: string,
  parameters: Record<string, unknown> | null,
  active: number,
  denominator: number,
): CommitteeReviewThreshold {
  if (type === 'info_action' || !bodyMayVote('committee', type, null))
    return { kind: 'not-required' };
  const major = wholeNumber(
    parameters?.protocol_major_ver ?? parameters?.protocol_major,
  );
  const minimum = wholeNumber(
    parameters?.committee_min_size ?? parameters?.committeeMinSize,
  );
  if (major === null || major < 9 || (major > 9 && minimum === null))
    return { kind: 'unavailable' };
  if (major > 9 && minimum !== null && active < minimum)
    return { kind: 'below-minimum', active, minimum };
  const { thresholdNumerator: n, thresholdDenominator: d } = snapshot;
  if (n === null || d === null) return { kind: 'unavailable' };
  // The ledger's empty ratio is zero; an all-abstaining committee cannot meet a positive quorum.
  const yesNeeded = Number(
    (BigInt(denominator) * BigInt(n) + BigInt(d) - 1n) / BigInt(d),
  );
  return {
    kind: 'required',
    yesNeeded: denominator === 0 && n > 0 ? 1 : yesNeeded,
    denominator,
    quorum: n / d,
  };
}

export function projectCommitteeReview(
  snapshot: CommitteeEpochSnapshot,
  type: string,
  parameters: Record<string, unknown> | null,
  ownCold: string | null,
  votes: readonly ChainVote[],
  names: ReadonlyMap<string, string>,
): CommitteeReview {
  const epoch = snapshot.epochNo;
  // The gateway returns chain order; the last counted event is the current vote.
  const latest = new Map(
    votes
      .filter((v) => v.counted && v.epoch <= epoch)
      .map((v, index) => [v.voter, { v, index }]),
  );
  const counts = { yes: 0, no: 0, abstain: 0 };
  let active = 0;
  const members = snapshot.members
    .filter((m) => !m.resigned && m.expirationEpoch >= epoch)
    .map((m) => {
      const aliases = m.hotCredential
        ? hotCredentialAliases(m.hotCredential)
        : [];
      if (m.hotCredential) active++;
      const vote = aliases.reduce<{ v: ChainVote; index: number } | undefined>(
        (newest, alias) => {
          const candidate = latest.get(alias);
          return candidate && (!newest || candidate.index > newest.index)
            ? candidate
            : newest;
        },
        undefined,
      )?.v;
      if (vote) counts[vote.vote]++;
      const date = vote ? new Date(vote.voted_at) : null;
      return {
        credential: m.coldCredential,
        name: names.get(m.coldCredential)?.trim() || null,
        own: m.coldCredential === ownCold,
        vote: vote
          ? {
              choice: vote.vote,
              date:
                date && Number.isFinite(date.getTime())
                  ? date.toISOString()
                  : null,
              rationale: vote.anchor_hash ? vote.anchor_url : null,
            }
          : null,
      };
    });
  members.sort(
    (a, b) =>
      Number(b.own) - Number(a.own) || a.credential.localeCompare(b.credential),
  );
  return {
    epoch,
    threshold: thresholdFor(
      snapshot,
      type,
      parameters,
      active,
      active - counts.abstain,
    ),
    counts,
    members,
  };
}
