import { bech32 } from 'bech32';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { mapBounded } from '../governance/gateway-actions';
import type { SurveyResponse } from './gateway-surveys';
import {
  count,
  SURVEY_PAGE_SIZE as PAGE,
  surveyCursor,
} from './surveys-read.contract';

export const stakeRoles = [0, 1, 3] as const;
export type StakeRole = (typeof stakeRoles)[number];
const lovelace = z
  .string()
  .regex(/^\d{1,20}$/)
  .transform(BigInt);
const snapshot = z.object({
  epoch: count,
  credentials: z
    .array(
      z.object({
        credential: z.string(),
        lovelace,
        has_snapshot_row: z.boolean(),
      }),
    )
    .max(PAGE),
});
const drep = z.object({ drep_id: z.string(), amount: lovelace });
const pool = z.object({ pool_id: z.string(), stake: lovelace });
type Read = BlockfrostService['readGatewayGovernance'];

export function snapshotId(
  role: StakeRole,
  { kind, hash }: NonNullable<SurveyResponse['credential']>,
) {
  if (role === 3) return kind === 1 ? `script:${hash}` : hash;
  const key = Buffer.from(hash, 'hex');
  if (role === 1) {
    if (kind !== 0) throw new Error('Invalid pool credential');
    return bech32.encode('pool', bech32.toWords(key));
  }
  return bech32.encode(
    'drep',
    bech32.toWords(Buffer.concat([Buffer.from([0x22 + kind]), key])),
  );
}

export async function* snapshotPages<T>(
  read: Read,
  route: string,
  schema: z.ZodType<T>,
  query = {},
) {
  const seen = new Set<string>();
  let after: string | null = null;
  do {
    const page = await read<unknown>(route, {
      ...query,
      limit: PAGE,
      ...(after && { after }),
    });
    const data = schema.safeParse(page.data);
    const next = surveyCursor.nullable().safeParse(page.next_cursor);
    if (
      !data.success ||
      !next.success ||
      (next.data && (seen.has(next.data) || seen.size >= 1000))
    )
      throw new GatewayGovernanceUnavailable(route, 200);
    after = next.data;
    if (after) seen.add(after);
    yield data.data;
  } while (after);
}

async function stakeholderBatch(
  read: Read,
  selector: number | 'latest',
  ids: string[],
  latestCompleted: number,
) {
  const route = `stake-snapshot/${selector}`;
  const powers = new Map<string, bigint>();
  let epoch: number | undefined;
  for await (const page of snapshotPages(read, route, snapshot, {
    credential: ids,
  })) {
    epoch ??= page.epoch;
    if (
      page.epoch !== epoch ||
      epoch > latestCompleted ||
      (selector !== 'latest' && epoch !== selector)
    )
      throw new GatewayGovernanceUnavailable(route, 200);
    for (const row of page.credentials) {
      if (
        row.credential !== ids[powers.size] ||
        (!row.has_snapshot_row && row.lovelace !== 0n)
      )
        throw new GatewayGovernanceUnavailable(route, 200);
      powers.set(row.credential, row.lovelace);
    }
  }
  if (epoch === undefined || powers.size !== ids.length)
    throw new GatewayGovernanceUnavailable(route, 200);
  return { epoch, powers };
}

/** Active stake and how many holders have any, over a whole distribution. */
export type StakeTotals = { lovelace: bigint; eligible: number };

async function distribution<T>(
  read: Read,
  route: string,
  schema: z.ZodType<T>,
  ids: Set<string>,
  parts: (row: T) => readonly [string, bigint],
  counts: (id: string) => boolean = () => true,
) {
  const powers = new Map<string, bigint>();
  if (!ids.size) return { powers, totals: null };
  const all = new Set<string>();
  const totals: StakeTotals = { lovelace: 0n, eligible: 0 };
  for await (const page of snapshotPages(
    read,
    route,
    z.array(schema).max(PAGE),
  )) {
    for (const row of page) {
      const [id, power] = parts(row);
      if (all.has(id)) throw new GatewayGovernanceUnavailable(route, 200);
      all.add(id);
      totals.lovelace += power;
      if (power > 0n && counts(id)) totals.eligible++;
      if (ids.has(id)) powers.set(id, power);
    }
  }
  return { powers, totals };
}

export async function readSurveyStake(
  read: Read,
  ids: Record<StakeRole, Set<string>>,
  endEpoch: number | null,
  tipEpoch: number,
) {
  const latestCompleted = tipEpoch - 1;
  const live = endEpoch === null || tipEpoch <= endEpoch;
  let epoch = live ? latestCompleted : endEpoch;
  if (epoch < 0)
    throw new GatewayGovernanceUnavailable('survey-weighting', 200);
  const stakeholders = [...ids[3]];
  const batches: string[][] = [];
  for (let i = 0; i < stakeholders.length; i += PAGE)
    batches.push(stakeholders.slice(i, i + PAGE));
  const first = batches.shift();
  const head = first
    ? await stakeholderBatch(
        read,
        live ? 'latest' : epoch,
        first,
        latestCompleted,
      )
    : undefined;
  if (head) epoch = head.epoch;
  const [dreps, pools, rest] = await Promise.all([
    distribution(
      read,
      `drep-distribution/${epoch}/dreps`,
      drep,
      ids[0],
      (row) => [row.drep_id, row.amount],
      // The predefined Abstain and No Confidence options hold stake but are
      // not DReps anyone could ask.
      (id) => id.startsWith('drep1'),
    ),
    distribution(read, `spo-distribution/${epoch}`, pool, ids[1], (row) => [
      row.pool_id,
      row.stake,
    ]),
    mapBounded(batches, (batch) =>
      stakeholderBatch(read, epoch, batch, latestCompleted),
    ),
  ]);
  const stake = head?.powers ?? new Map<string, bigint>();
  for (const { powers } of rest)
    for (const [id, value] of powers) stake.set(id, value);
  return {
    epoch,
    live,
    powers: { 0: dreps.powers, 1: pools.powers, 3: stake },
    // Stakeholders have no published whole-population total.
    totals: { 0: dreps.totals, 1: pools.totals, 3: null } as Record<
      StakeRole,
      StakeTotals | null
    >,
  };
}
