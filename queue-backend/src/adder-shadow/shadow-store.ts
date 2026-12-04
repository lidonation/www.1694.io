import { DataSource, QueryRunner } from 'typeorm';
import type { BlockRef, ChainPoint, GovernanceTx } from './adder-events';
import type { ChainStep } from './block-assembler';

/** A block would skip or fork the committed chain; replay from the checkpoint is required. */
export class ChainContinuityError extends Error {}
/** A rollback targets a point the shadow never committed; rebuild from an older start point. */
export class UnrecoverableRollbackError extends Error {}
/** Another writer holds the projection. */
export class ShadowBusyError extends Error {}

export interface ShadowCheckpoint {
  networkMagic: number;
  point: BlockRef | null;
  sourcePosition: string;
  awaitingResync: boolean;
  haltReason: string | null;
}

export type StepOutcome = 'applied' | 'duplicate' | 'rolled-back';

const SCHEMA = /^[a-z][a-z0-9_]{0,40}$/;
const RESERVED = new Set(['public', 'pg_catalog', 'information_schema']);

/** The shadow lives only in its own schema; live application tables are never named here. */
export function shadowSchema(name: string): string {
  if (!SCHEMA.test(name) || RESERVED.has(name) || name.startsWith('pg_'))
    throw new Error(`unsafe SQL identifier: ${name}`);
  return name;
}

export function shadowDdl(schema: string): string {
  const s = shadowSchema(schema);
  const tx = `block_hash text NOT NULL REFERENCES ${s}.blocks(block_hash) ON DELETE CASCADE,
    slot bigint NOT NULL, tx_hash text NOT NULL, tx_index integer NOT NULL`;
  return `CREATE SCHEMA IF NOT EXISTS ${s};
  CREATE TABLE IF NOT EXISTS ${s}.blocks (
    block_hash text PRIMARY KEY, slot bigint NOT NULL UNIQUE,
    block_number bigint NOT NULL UNIQUE, is_start boolean NOT NULL DEFAULT false);
  CREATE TABLE IF NOT EXISTS ${s}.checkpoint (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    network_magic integer NOT NULL,
    block_hash text REFERENCES ${s}.blocks(block_hash),
    source_position bigint NOT NULL DEFAULT 0,
    awaiting_resync boolean NOT NULL DEFAULT false,
    halt_reason text,
    updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS ${s}.journal (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    op text NOT NULL CHECK (op IN ('apply','revert')),
    block_hash text NOT NULL, slot bigint NOT NULL, block_number bigint NOT NULL,
    committed_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS ${s}.proposals (${tx}, proposal_index integer NOT NULL,
    action_type text NOT NULL, deposit numeric(20,0) NOT NULL, reward_account text NOT NULL,
    action_data jsonb, anchor_url text, anchor_hash text,
    PRIMARY KEY (tx_hash, proposal_index));
  CREATE TABLE IF NOT EXISTS ${s}.votes (${tx}, voter_type text NOT NULL, voter_hash text NOT NULL,
    voter_id text NOT NULL, gov_action_tx_id text NOT NULL, gov_action_index integer NOT NULL,
    vote text NOT NULL, anchor_url text, anchor_hash text,
    PRIMARY KEY (tx_hash, voter_type, voter_hash, gov_action_tx_id, gov_action_index));
  CREATE TABLE IF NOT EXISTS ${s}.drep_certificates (${tx}, ordinal integer NOT NULL,
    certificate_type text NOT NULL, drep_hash text NOT NULL, drep_id text NOT NULL,
    deposit numeric(20,0) NOT NULL, anchor_url text, anchor_hash text,
    PRIMARY KEY (tx_hash, ordinal));
  CREATE TABLE IF NOT EXISTS ${s}.vote_delegations (${tx}, ordinal integer NOT NULL,
    certificate_type text NOT NULL, stake_credential text NOT NULL, drep_type text NOT NULL,
    drep_hash text, drep_id text, pool_key_hash text, deposit numeric(20,0) NOT NULL,
    PRIMARY KEY (tx_hash, ordinal));
  CREATE TABLE IF NOT EXISTS ${s}.committee_certificates (${tx}, ordinal integer NOT NULL,
    certificate_type text NOT NULL, cold_credential text NOT NULL, hot_credential text,
    anchor_url text, anchor_hash text, PRIMARY KEY (tx_hash, ordinal));
  CREATE INDEX IF NOT EXISTS votes_block ON ${s}.votes (block_hash);
  CREATE INDEX IF NOT EXISTS proposals_block ON ${s}.proposals (block_hash);
  CREATE INDEX IF NOT EXISTS drep_certificates_block ON ${s}.drep_certificates (block_hash);
  CREATE INDEX IF NOT EXISTS vote_delegations_block ON ${s}.vote_delegations (block_hash);
  CREATE INDEX IF NOT EXISTS committee_certificates_block ON ${s}.committee_certificates (block_hash);`;
}

/**
 * Creates the isolated schema and its checkpoint at a chosen start block (or origin). The start
 * block is the oldest point the shadow can roll back to; Adder must intersect there.
 */
export async function initShadow(
  db: DataSource,
  schema: string,
  networkMagic: number,
  start: BlockRef | null,
): Promise<void> {
  const s = shadowSchema(schema);
  await db.transaction(async (m) => {
    await m.query(shadowDdl(s));
    const [existing] = await m.query<
      { network_magic: number; start: string | null }[]
    >(
      `SELECT network_magic, (SELECT block_hash FROM ${s}.blocks WHERE is_start) AS start
       FROM ${s}.checkpoint`,
    );
    if (existing) {
      if (existing.network_magic !== networkMagic)
        throw new Error(
          `shadow ${s} belongs to network ${existing.network_magic}`,
        );
      if (existing.start !== (start?.hash ?? null))
        throw new Error(
          `shadow ${s} already starts at ${existing.start ?? 'origin'}`,
        );
      return;
    }
    if (start)
      await m.query(
        `INSERT INTO ${s}.blocks (block_hash, slot, block_number, is_start) VALUES ($1,$2,$3,true)`,
        [start.hash, start.slot, start.number],
      );
    await m.query(
      `INSERT INTO ${s}.checkpoint (network_magic, block_hash) VALUES ($1,$2)`,
      [networkMagic, start?.hash ?? null],
    );
  });
}

interface CheckpointRow {
  network_magic: number;
  block_hash: string | null;
  slot: string | null;
  block_number: string | null;
  source_position: string;
  awaiting_resync: boolean;
  halt_reason: string | null;
}

const toCheckpoint = (row: CheckpointRow): ShadowCheckpoint => ({
  networkMagic: row.network_magic,
  point: row.block_hash
    ? {
        hash: row.block_hash,
        slot: Number(row.slot),
        number: Number(row.block_number),
      }
    : null,
  sourcePosition: String(row.source_position),
  awaitingResync: row.awaiting_resync,
  haltReason: row.halt_reason,
});

async function loadCheckpoint(
  q: DataSource | QueryRunner,
  s: string,
  lock: boolean,
): Promise<ShadowCheckpoint> {
  const [row] = (await q.query(
    `SELECT c.*, b.slot, b.block_number FROM ${s}.checkpoint c
     LEFT JOIN ${s}.blocks b USING (block_hash)${lock ? ' FOR UPDATE OF c' : ''}`,
  )) as CheckpointRow[];
  if (!row) throw new Error(`shadow ${s} is not initialised`);
  return toCheckpoint(row);
}

export async function readCheckpoint(
  db: DataSource,
  schema: string,
): Promise<ShadowCheckpoint> {
  return loadCheckpoint(db, shadowSchema(schema), false);
}

/**
 * Committed points, newest first and exponentially spaced, for Adder's
 * `--input-chainsync-intersect-point`. The node intersects at the newest one still on its chain,
 * so recovery works even when the checkpoint itself was forked away.
 */
export async function intersectPoints(
  db: DataSource,
  schema: string,
  count = 16,
): Promise<BlockRef[]> {
  const s = shadowSchema(schema);
  const cp = await readCheckpoint(db, s);
  if (!cp.point) return [];
  const rows = await db.query<
    { block_hash: string; slot: string; block_number: string }[]
  >(
    `SELECT block_hash, slot, block_number FROM ${s}.blocks
       WHERE block_number <= $1 AND (is_start OR block_number IN (
         SELECT $1::bigint - (power(2, g) - 1)::bigint FROM generate_series(0, $2) g))
       ORDER BY block_number DESC`,
    [cp.point.number, count - 1],
  );
  return rows.map((r) => ({
    hash: r.block_hash,
    slot: Number(r.slot),
    number: Number(r.block_number),
  }));
}

export const formatIntersect = (points: ChainPoint[]): string =>
  points.map((p) => `${p.slot}.${p.hash}`).join(',');

async function insertGovernance(
  r: QueryRunner,
  s: string,
  block: BlockRef,
  txs: GovernanceTx[],
) {
  for (const tx of txs) {
    const base = [block.hash, block.slot, tx.txHash, tx.txIndex];
    for (const p of tx.proposals)
      await r.query(
        `INSERT INTO ${s}.proposals VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          ...base,
          p.index,
          p.actionType,
          p.deposit,
          p.rewardAccount,
          JSON.stringify(p.actionData),
          p.anchor.url,
          p.anchor.dataHash,
        ],
      );
    for (const v of tx.votes)
      await r.query(
        `INSERT INTO ${s}.votes VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          ...base,
          v.voterType,
          v.voterHash,
          v.voterId,
          v.govActionTxId,
          v.govActionIndex,
          v.vote,
          v.anchor.url,
          v.anchor.dataHash,
        ],
      );
    for (const [i, c] of tx.drepCertificates.entries())
      await r.query(
        `INSERT INTO ${s}.drep_certificates VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          ...base,
          i,
          c.certificateType,
          c.drepHash,
          c.drepId,
          c.deposit,
          c.anchor.url,
          c.anchor.dataHash,
        ],
      );
    for (const [i, c] of tx.voteDelegations.entries())
      await r.query(
        `INSERT INTO ${s}.vote_delegations VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          ...base,
          i,
          c.certificateType,
          c.stakeCredential,
          c.drepType,
          c.drepHash,
          c.drepId,
          c.poolKeyHash,
          c.deposit,
        ],
      );
    for (const [i, c] of tx.committeeCertificates.entries())
      await r.query(
        `INSERT INTO ${s}.committee_certificates VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          ...base,
          i,
          c.certificateType,
          c.coldCredential,
          c.hotCredential,
          c.anchor.url,
          c.anchor.dataHash,
        ],
      );
  }
}

async function forward(
  r: QueryRunner,
  s: string,
  cp: ShadowCheckpoint,
  step: Extract<ChainStep, { kind: 'forward' }>,
): Promise<StepOutcome> {
  const { block } = step;
  const [known] = (await r.query(
    `SELECT slot FROM ${s}.blocks WHERE block_hash=$1`,
    [block.hash],
  )) as { slot: string }[];
  if (known) {
    if (Number(known.slot) !== block.slot)
      throw new ChainContinuityError(
        `block ${block.hash} redelivered at slot ${block.slot}, committed at ${known.slot}`,
      );
    return 'duplicate';
  }
  const tip = cp.point;
  const expected = tip ? tip.number + 1 : 0;
  if (block.number !== expected || (tip && block.slot <= tip.slot))
    throw new ChainContinuityError(
      block.number > expected
        ? `gap: block ${block.number} follows committed block ${expected - 1}`
        : `fork without rollback: block ${block.number} (${block.hash}) does not extend committed block ${expected - 1}`,
    );
  await r.query(
    `INSERT INTO ${s}.blocks (block_hash, slot, block_number) VALUES ($1,$2,$3)`,
    [block.hash, block.slot, block.number],
  );
  await insertGovernance(r, s, block, step.governance);
  await r.query(
    `INSERT INTO ${s}.journal (op, block_hash, slot, block_number) VALUES ('apply',$1,$2,$3)`,
    [block.hash, block.slot, block.number],
  );
  await r.query(`UPDATE ${s}.checkpoint SET block_hash=$1`, [block.hash]);
  return 'applied';
}

async function backward(
  r: QueryRunner,
  s: string,
  cp: ShadowCheckpoint,
  point: ChainPoint,
): Promise<StepOutcome> {
  const origin = point.hash === '';
  const [target] = origin
    ? [null]
    : ((await r.query(
        `SELECT block_hash FROM ${s}.blocks WHERE block_hash=$1 AND slot=$2`,
        [point.hash, point.slot],
      )) as { block_hash: string }[]);
  if (!origin && !target) {
    if (cp.point && point.slot > cp.point.slot)
      throw new ChainContinuityError(
        `rollback to uncommitted future point ${point.slot}.${point.hash}`,
      );
    throw new UnrecoverableRollbackError(
      `rollback to ${point.slot}.${point.hash} is outside the committed history`,
    );
  }
  if (origin) {
    const [start] = (await r.query(
      `SELECT 1 FROM ${s}.blocks WHERE is_start LIMIT 1`,
    )) as unknown[];
    if (start)
      throw new UnrecoverableRollbackError(
        'rollback to origin precedes the configured start block',
      );
  }
  await r.query(
    `UPDATE ${s}.checkpoint SET block_hash=$1, awaiting_resync=false, halt_reason=NULL`,
    [origin ? null : point.hash],
  );
  await r.query(
    `WITH removed AS (DELETE FROM ${s}.blocks WHERE slot > $1 AND NOT is_start
       RETURNING block_hash, slot, block_number)
     INSERT INTO ${s}.journal (op, block_hash, slot, block_number)
     SELECT 'revert', block_hash, slot, block_number FROM removed ORDER BY slot DESC`,
    [origin ? -1 : point.slot],
  );
  return 'rolled-back';
}

interface Queryable {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
}

/** Takes a transaction-scoped advisory lock so only one writer changes `label` at a time. */
export async function lockSingleWriter(
  q: Queryable,
  key: string,
  label: string,
): Promise<void> {
  const [{ locked }] = (await q.query(
    'SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked',
    [key],
  )) as { locked: boolean }[];
  if (!locked) throw new ShadowBusyError(`${label} has another writer`);
}

async function writer<T>(
  db: DataSource,
  s: string,
  work: (r: QueryRunner, cp: ShadowCheckpoint) => Promise<T>,
): Promise<T> {
  const r = db.createQueryRunner();
  await r.connect();
  try {
    await r.startTransaction();
    await lockSingleWriter(r, `adder-shadow:${s}`, `shadow ${s}`);
    const result = await work(r, await loadCheckpoint(r, s, true));
    await r.query(`UPDATE ${s}.checkpoint SET updated_at=now()`);
    await r.commitTransaction();
    return result;
  } finally {
    if (r.isTransactionActive) await r.rollbackTransaction();
    await r.release();
  }
}

/**
 * Commits one block or rollback, its journal entry, the chain checkpoint and the source position
 * in a single PostgreSQL transaction. A failure anywhere leaves the previous checkpoint intact.
 */
export function commitStep(
  db: DataSource,
  schema: string,
  step: ChainStep,
): Promise<StepOutcome> {
  const s = shadowSchema(schema);
  return writer(db, s, async (r, cp) => {
    if (cp.awaitingResync && step.kind === 'forward')
      throw new ChainContinuityError(
        `shadow is awaiting resync: ${cp.haltReason}`,
      );
    const outcome =
      step.kind === 'forward'
        ? await forward(r, s, cp, step)
        : await backward(r, s, cp, step.point);
    await r.query(
      `UPDATE ${s}.checkpoint SET source_position=GREATEST(source_position,$1::bigint)`,
      [step.position],
    );
    return outcome;
  });
}

/** Records why the stream was rejected; only a rollback to a committed point clears it. */
export function haltForResync(
  db: DataSource,
  schema: string,
  reason: string,
): Promise<void> {
  const s = shadowSchema(schema);
  return writer(db, s, async (r) => {
    await r.query(
      `UPDATE ${s}.checkpoint SET awaiting_resync=true, halt_reason=$1`,
      [reason.slice(0, 1000)],
    );
  });
}

/** Moves the source cursor past rows skipped while waiting for a resync rollback. */
export function skipSource(
  db: DataSource,
  schema: string,
  position: string,
): Promise<void> {
  const s = shadowSchema(schema);
  return writer(db, s, async (r) => {
    await r.query(
      `UPDATE ${s}.checkpoint SET source_position=GREATEST(source_position,$1::bigint)`,
      [position],
    );
  });
}
