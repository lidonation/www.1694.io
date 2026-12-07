import { Logger } from '@nestjs/common';
import { poolVoterId } from './stake-epoch-source';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { TallyVote } from 'src/common/governance-tally.types';
import { drepIdAliasKey } from './drep-stake.util';
import type { calculateTally } from './governance-tally';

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
function asAda(value: string | null | undefined): number | null {
  return value === null || value === undefined
    ? null
    : Number(value) / 1_000_000;
}
export function tallyEnvelope(
  tally: ReturnType<typeof calculateTally>,
): TallyEnvelope {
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

export interface TallySource {
  tallies(
    ids: string[],
    options?: { includeCommitteeNonVoters?: boolean },
  ): Promise<Map<string, TallyEnvelope>>;
}
const sources = new WeakMap<BlockfrostService, TallySource>();

export function registerTallySource(
  chain: BlockfrostService,
  source: TallySource,
): void {
  sources.set(chain, source);
}

const logger = new Logger('GovernanceTallies');
let unregisteredLogged = false;

/**
 * Tallies read from the Cardano gateway, for consumers that hold only the chain
 * service; `db` is unused. A tally is always a part of its page, so without a
 * gateway reader every tally is left out (logged once), never read elsewhere.
 */
export async function loadGovernanceTallies(
  _db: unknown,
  chain: BlockfrostService,
  proposalIds: string[],
  options: { includeCommitteeNonVoters?: boolean } = {},
): Promise<Map<string, TallyEnvelope>> {
  const source = sources.get(chain);
  if (source) return source.tallies(proposalIds, options);
  if (!unregisteredLogged && proposalIds.length) {
    unregisteredLogged = true;
    logger.warn('Governance action tallies unavailable: no gateway reader');
  }
  return new Map();
}
