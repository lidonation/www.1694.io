import { bech32 } from 'bech32';
import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { StakeMember } from 'src/common/governance-tally.types';
import { MAX_ADA_SUPPLY_LOVELACE } from 'src/common/ada-supply';
import { drepIdAliasKey } from './drep-stake.util';

export const STAKE_EPOCHS_SQL = `SELECT e.body,e.epoch_no,e.expected_members,
  m.voter,m.amount_lovelace::text,m.active,m.default_vote
  FROM governance_stake_epochs e
  LEFT JOIN governance_stake_epoch_members m ON m.body=e.body AND m.epoch_no=e.epoch_no
  WHERE e.body=ANY($1::text[]) AND e.epoch_no=ANY($2::integer[]) AND e.complete=true`;
export interface StakeEpochDistributions {
  drepDistribution: StakeMember[] | null;
  poolDistribution: StakeMember[] | null;
}
interface Row {
  body: 'drep' | 'spo';
  epoch_no: number;
  expected_members: number;
  voter: string | null;
  amount_lovelace: string | null;
  active: boolean | null;
  default_vote: string | null;
}
const logger = new Logger('StakeEpochSource');
const CACHE_MS = 60_000;
const MAX_EPOCHS = 128;
const empty = (): StakeEpochDistributions => ({
  drepDistribution: null,
  poolDistribution: null,
});
const caches = new WeakMap<
  DataSource,
  Map<number, { until: number; value: Promise<StakeEpochDistributions> }>
>();

/** Blockfrost-compatible gateways can encode the same pool as bech32 or key hash. */
export function poolVoterId(voter: string): string | null {
  try {
    if (/^[a-f\d]{56}$/i.test(voter))
      return bech32.encode('pool', bech32.toWords(Buffer.from(voter, 'hex')));
    const decoded = bech32.decode(voter, 128);
    if (
      decoded.prefix !== 'pool' ||
      bech32.fromWords(decoded.words).length !== 28
    )
      return null;
    return bech32.encode('pool', decoded.words);
  } catch {
    return null;
  }
}
function distribution(rows: Row[]): StakeMember[] | null {
  const first = rows[0];
  if (
    !first ||
    !Number.isSafeInteger(first.expected_members) ||
    first.expected_members < 0 ||
    first.expected_members > 100_000
  )
    return null;
  if (first.expected_members === 0)
    return rows.length === 1 && first.voter === null ? [] : null;
  if (rows.length !== first.expected_members) return null;
  const members: StakeMember[] = [];
  const seen = new Set<string>();
  let total = 0n;
  for (const row of rows) {
    if (
      row.expected_members !== first.expected_members ||
      typeof row.voter !== 'string' ||
      !row.voter ||
      typeof row.amount_lovelace !== 'string' ||
      row.amount_lovelace.length > 17 ||
      !/^\d+$/.test(row.amount_lovelace) ||
      typeof row.active !== 'boolean' ||
      !['none', 'abstain', 'no_confidence'].includes(row.default_vote ?? '')
    )
      return null;
    const voter = row.body === 'spo' ? poolVoterId(row.voter) : row.voter;
    if (!voter) return null;
    const key = row.body === 'spo' ? voter : drepIdAliasKey(voter);
    if (seen.has(key)) return null;
    seen.add(key);
    total += BigInt(row.amount_lovelace);
    if (total > MAX_ADA_SUPPLY_LOVELACE) return null;
    members.push({
      voter,
      stakeLovelace: row.amount_lovelace,
      active: row.active,
      ...(row.default_vote === 'abstain' || row.default_vote === 'no_confidence'
        ? { defaultVote: row.default_vote }
        : {}),
    });
  }
  return members;
}
async function readEpochs(
  db: DataSource,
  epochs: number[],
): Promise<Map<number, StakeEpochDistributions>> {
  const values = new Map<number, StakeEpochDistributions>(
    epochs.map((e) => [e, empty()]),
  );
  const groups = new Map<string, Row[]>();
  try {
    const rows = await db.query<Row[]>(STAKE_EPOCHS_SQL, [
      ['drep', 'spo'],
      epochs,
    ]);
    for (const row of rows) {
      if (!values.has(row.epoch_no) || !['drep', 'spo'].includes(row.body))
        continue;
      const key = `${row.epoch_no}:${row.body}`;
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      const result = values.get(group[0].epoch_no);
      if (result)
        result[
          group[0].body === 'spo' ? 'poolDistribution' : 'drepDistribution'
        ] = distribution(group);
    }
  } catch (error) {
    // Availability is not a license to substitute another epoch or today's stake.
    logger.warn(
      `Stake epoch read failed; tallies stay unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
    return new Map(epochs.map((e) => [e, empty()]));
  }
  return values;
}

/** Shared DRep/SPO read: one query for each batch of missing distinct epochs, never per action. */
export async function loadStakeEpochs(
  db: DataSource,
  requested: number[],
): Promise<Map<number, StakeEpochDistributions>> {
  if (process.env.GOVERNANCE_STAKE_TALLIES_ENABLED !== 'true') return new Map();
  const epochs = [
    ...new Set(requested.filter((e) => Number.isSafeInteger(e) && e >= 0)),
  ];
  if (!epochs.length) return new Map();
  let cache = caches.get(db);
  if (!cache) {
    cache = new Map();
    caches.set(db, cache);
  }
  const entries = new Map<
    number,
    { until: number; value: Promise<StakeEpochDistributions> }
  >();
  const missing: number[] = [];
  for (const epoch of epochs) {
    const hit = cache.get(epoch);
    if (hit && Date.now() < hit.until) entries.set(epoch, hit);
    else missing.push(epoch);
  }
  if (missing.length) {
    const query = readEpochs(db, missing);
    for (const epoch of missing) {
      const entry = {
        until: Infinity,
        value: query.then((results) => results.get(epoch) ?? empty()),
      };
      entries.set(epoch, entry);
      if (cache.size >= MAX_EPOCHS) {
        const oldest = cache.keys().next().value as number | undefined;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(epoch, entry);
    }
  }
  const result = new Map<number, StakeEpochDistributions>();
  await Promise.all(
    [...entries].map(async ([epoch, entry]) => {
      const value = await entry.value;
      if (value.drepDistribution === null && value.poolDistribution === null) {
        if (cache.get(epoch) === entry) cache.delete(epoch);
      } else if (entry.until === Infinity) entry.until = Date.now() + CACHE_MS;
      result.set(epoch, value);
    }),
  );
  return result;
}
