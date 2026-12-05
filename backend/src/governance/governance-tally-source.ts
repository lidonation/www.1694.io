import {
  committeeContext,
  committeeReadNetwork,
  unavailableCommittee,
  COMMITTEE_EPOCHS_SQL,
} from './committee-epoch';
import {
  committeeGatewayEnabled,
  loadGatewayCommittees,
} from './committee-gateway';
import { loadStakeEpochs, poolVoterId } from './stake-epoch-source';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type {
  TallyAction,
  TallyContext,
  TallyVote,
} from 'src/common/governance-tally.types';
import { cachedChainEpoch } from './profile-metrics';
import { drepIdAliasKey } from './drep-stake.util';
import { calculateTally } from './governance-tally';

export const TALLY_ACTIONS_SQL = `SELECT id, governance_type, governance_description, expiration_epoch,
  ratified_epoch, enacted_epoch, dropped_epoch, expired_epoch
  FROM proposals WHERE id = ANY($1::text[])`;
export const TALLY_VOTES_SQL = `SELECT pv.proposal_id, pv.voter, LOWER(pv.voter_role) AS voter_role,
  LOWER(pv.vote) AS vote, pv.voting_power_lovelace::text, pv.vote_epoch,
  pv.block_slot, pv.tx_index, pv.block_time, pv.id AS vote_id,
  CASE WHEN LOWER(pv.voter_role) = 'drep' THEN des.amount_lovelace::text END AS epoch_stake_lovelace
  FROM proposal_votes pv
  LEFT JOIN drep_epoch_stake des ON LOWER(pv.voter_role) = 'drep'
    AND des.drep_id = pv.voter AND des.epoch_no = pv.vote_epoch
  WHERE pv.proposal_id = ANY($1::text[])
  ORDER BY pv.block_slot DESC NULLS LAST, pv.tx_index DESC NULLS LAST,
    pv.block_time DESC NULLS LAST, pv.id DESC`;

/** Votes and complete epoch sets share the second batch; no extra round trip per action. */
export const TALLY_INPUTS_SQL = `SELECT
  (SELECT COALESCE(jsonb_agg(v ORDER BY v.block_slot DESC NULLS LAST,
    v.tx_index DESC NULLS LAST, v.block_time DESC NULLS LAST, v.vote_id DESC), '[]'::jsonb)
    FROM (${TALLY_VOTES_SQL}) v) AS votes,
  (SELECT COALESCE(jsonb_agg(c.snapshot), '[]'::jsonb) FROM (${COMMITTEE_EPOCHS_SQL}) c) AS committee_epochs`;

export interface TallyEnvelope extends ReturnType<typeof calculateTally> {
  /** Compatibility only until #328: same immutable vote facts, no live stake. */
  drep_yes_count: number;
  drep_no_count: number;
  drep_abstain_count: number;
  drep_yes_stake: number | null;
  drep_no_stake: number | null;
  drep_abstain_stake: number | null;
  drep_total_active_stake: number | null;
  spo_yes_count: number;
  spo_no_count: number;
  spo_abstain_count: number;
  cc_yes_count: number;
  cc_no_count: number;
  cc_abstain_count: number;
  voteCounts: Record<string, Record<string, number>>;
}
const MAX_CACHED_EPOCHS = 128;
const PARAMETER_CACHE_MS = 60_000;
type Params = Record<string, unknown> | null;
const parameterCaches = new WeakMap<
  BlockfrostService,
  Map<number, { until: number; value: Promise<Params> }>
>();

export async function epochParameters(
  chain: BlockfrostService,
  epoch: number,
): Promise<Params> {
  let cache = parameterCaches.get(chain);
  if (!cache) {
    cache = new Map();
    parameterCaches.set(chain, cache);
  }
  const hit = cache.get(epoch);
  if (hit && Date.now() < hit.until) return hit.value;
  const value = (async (): Promise<Params> => {
    try {
      const result: unknown = await chain.getEpochParameters(epoch);
      if (!result || typeof result !== 'object' || Array.isArray(result))
        return null;
      const parameters = result as Record<string, unknown>;
      // A gateway falling back to latest must not silently change historical rules.
      return parameters.epoch === epoch ? parameters : null;
    } catch {
      return null;
    }
  })();
  if (cache.size >= MAX_CACHED_EPOCHS) {
    const oldest = [...cache.keys()][0];
    if (oldest !== undefined) cache.delete(oldest);
  }
  const entry = { value, until: Infinity };
  cache.set(epoch, entry);
  const result = await value;
  // Cache only a confirmed exact-epoch answer; a gateway miss is retried next request.
  if (result === null) {
    if (cache.get(epoch) === entry) cache.delete(epoch);
  } else entry.until = Date.now() + PARAMETER_CACHE_MS;
  return result;
}
function closureEpoch(action: TallyAction): number | null {
  const epochs = [
    action.ratified_epoch,
    action.dropped_epoch,
    action.expired_epoch,
  ].filter(
    (e): e is number =>
      typeof e === 'number' && Number.isSafeInteger(e) && e >= 0,
  );
  if (epochs.length) return Math.min(...epochs);
  // Enactment follows ratification at the next boundary; do not infer from expiry.
  if (typeof action.enacted_epoch === 'number' && action.enacted_epoch > 0)
    return action.enacted_epoch - 1;
  return null;
}
function asAda(value: string | null | undefined): number | null {
  return value === null || value === undefined
    ? null
    : Number(value) / 1_000_000;
}
function envelope(tally: ReturnType<typeof calculateTally>): TallyEnvelope {
  const drep = tally.tallies.find((t) => t.body === 'drep');
  const spo = tally.tallies.find((t) => t.body === 'spo');
  const cc = tally.tallies.find((t) => t.body === 'committee');
  const voteCounts: Record<string, Record<string, number>> = {};
  for (const body of tally.tallies)
    voteCounts[
      body.body === 'committee' ? 'constitutional_committee' : body.body
    ] = { yes: body.yes, no: body.no, abstain: body.abstain };
  return {
    ...tally,
    drep_yes_count: drep?.yes ?? 0,
    drep_no_count: drep?.no ?? 0,
    drep_abstain_count: drep?.abstain ?? 0,
    drep_yes_stake: asAda(drep?.yesStakeLovelace),
    drep_no_stake: asAda(drep?.noStakeLovelace),
    drep_abstain_stake: asAda(drep?.abstainStakeLovelace),
    drep_total_active_stake: null,
    spo_yes_count: spo?.yes ?? 0,
    spo_no_count: spo?.no ?? 0,
    spo_abstain_count: spo?.abstain ?? 0,
    cc_yes_count: cc?.yes ?? 0,
    cc_no_count: cc?.no ?? 0,
    cc_abstain_count: cc?.abstain ?? 0,
    voteCounts,
  };
}

/** Descending chain order and normalized aliases must identify one final vote per member. */
export function tallyVotesByAction(
  rows: Array<TallyVote & { proposal_id: string }>,
) {
  const votesByAction = new Map<string, TallyVote[]>();
  const seen = new Set<string>();
  const invalidPoolVoters = new Set<string>();
  for (const row of rows) {
    const pool = row.voter_role === 'spo' ? poolVoterId(row.voter) : null;
    if (row.voter_role === 'spo' && pool === null)
      invalidPoolVoters.add(row.proposal_id);
    const voter =
      row.voter_role === 'drep'
        ? drepIdAliasKey(row.voter)
        : (pool ?? row.voter);
    const key = JSON.stringify([row.proposal_id, row.voter_role, voter]);
    if (seen.has(key)) continue;
    seen.add(key);
    const votes = votesByAction.get(row.proposal_id) ?? [];
    votes.push(pool === null ? row : { ...row, voter: pool });
    votesByAction.set(row.proposal_id, votes);
  }
  return { votesByAction, invalidPoolVoters };
}

/** Bounded fact/snapshot batch queries; chain parameters are cached by exact epoch. */
export async function loadGovernanceTallies(
  db: DataSource,
  chain: BlockfrostService,
  proposalIds: string[],
  options: { includeCommitteeNonVoters?: boolean } = {},
): Promise<Map<string, TallyEnvelope>> {
  const ids = [...new Set(proposalIds)];
  if (ids.length === 0) return new Map();
  const actions = await db.query<TallyAction[]>(TALLY_ACTIONS_SQL, [ids]);
  const hasOpen = actions.some(
    (a) => closureEpoch(a) === null && a.enacted_epoch === null,
  );
  const tip = hasOpen ? await cachedChainEpoch(chain) : null;
  const epochs = new Map(actions.map((a) => [a.id, closureEpoch(a) ?? tip]));
  const params = new Map<number, Params>();
  const distinct = [
    ...new Set([...epochs.values()].filter((e): e is number => e !== null)),
  ];
  type VoteRow = TallyVote & { proposal_id: string };
  const network = committeeReadNetwork();
  // COMMITTEE_GATEWAY reads committee state from the gateway, not the synced tables.
  const viaGateway = network !== undefined && committeeGatewayEnabled(chain);
  let rows: VoteRow[];
  let snapshots: Array<{ epochNo: number }> = [];
  if (network && !viaGateway) {
    const [batch] = await db.query<
      Array<{ votes: VoteRow[]; committee_epochs: Array<{ epochNo: number }> }>
    >(TALLY_INPUTS_SQL, [ids, distinct, network]);
    rows = batch?.votes ?? [];
    snapshots = batch?.committee_epochs ?? [];
  } else rows = await db.query<VoteRow[]>(TALLY_VOTES_SQL, [ids]);
  const stored = new Map<number, unknown>();
  const duplicateEpochs = new Set<number>();
  for (const snapshot of snapshots) {
    if (!snapshot || !Number.isSafeInteger(snapshot.epochNo)) continue;
    if (stored.has(snapshot.epochNo)) duplicateEpochs.add(snapshot.epochNo);
    stored.set(snapshot.epochNo, snapshot);
  }
  for (const epoch of duplicateEpochs) stored.delete(epoch);
  if (viaGateway)
    for (const [epoch, snapshot] of await loadGatewayCommittees(
      chain,
      network,
      distinct,
      rows.filter((r) => r.voter_role === 'constitutional_committee'),
    ))
      stored.set(epoch, snapshot);
  const distributions = await loadStakeEpochs(db, distinct);
  // Bound concurrency even on a large legacy timeline request.
  for (let i = 0; i < distinct.length; i += 6) {
    await Promise.all(
      distinct.slice(i, i + 6).map(async (e) => {
        params.set(e, await epochParameters(chain, e));
      }),
    );
  }
  const { votesByAction, invalidPoolVoters } = tallyVotesByAction(rows);
  return new Map(
    actions.map((action) => {
      const epoch = epochs.get(action.id) ?? null;
      const context: TallyContext = {
        epoch,
        parameters: epoch === null ? null : (params.get(epoch) ?? null),
        ...(network && epoch !== null
          ? committeeContext(stored.get(epoch), network, epoch)
          : unavailableCommittee()),
        // Complete ledger snapshots are separate from the rolling DRep cache.
        drepDistribution:
          epoch === null
            ? null
            : (distributions.get(epoch)?.drepDistribution ?? null),
        poolDistribution:
          epoch === null || invalidPoolVoters.has(action.id)
            ? null
            : (distributions.get(epoch)?.poolDistribution ?? null),
      };
      return [
        action.id,
        envelope(
          calculateTally(
            action,
            votesByAction.get(action.id) ?? [],
            context,
            options.includeCommitteeNonVoters,
          ),
        ),
      ];
    }),
  );
}
