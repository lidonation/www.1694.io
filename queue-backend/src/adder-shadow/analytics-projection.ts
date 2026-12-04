import { DataSource, EntityManager } from 'typeorm';
import {
  ShadowBusyError,
  lockSingleWriter,
  shadowSchema,
} from './shadow-store';

export interface VoteFact {
  blockHash: string;
  slot: number;
  txHash: string;
  txIndex: number;
  voterType: string;
  voterHash: string;
  govActionTxId: string;
  govActionIndex: number;
  vote: string;
}
export interface DelegationFact {
  blockHash: string;
  slot: number;
  txHash: string;
  txIndex: number;
  ordinal: number;
  stakeCredential: string;
  target: string;
}
export interface FactSet {
  votes: VoteFact[];
  delegations: DelegationFact[];
}
export interface JournalChange extends FactSet {
  seq: string;
  op: 'apply' | 'revert';
  blockHash: string;
}
export interface Tallies {
  votes: { action: string; voterType: string; vote: string; count: number }[];
  delegations: { target: string; count: number }[];
}

/**
 * A rebuildable analytical projection with its own failure boundary. `apply` must either be
 * atomic with its checkpoint or idempotent on replay (facts are keyed, reverts delete by block),
 * because the shadow and the analytical store never share a transaction.
 */
export interface AnalyticsStore {
  checkpoint(): Promise<string | null>;
  apply(changes: JournalChange[], seq: string): Promise<void>;
  replace(facts: FactSet, seq: string): Promise<void>;
  tallies(): Promise<Tallies>;
}

const voteKey = (f: VoteFact) =>
  [f.txHash, f.voterType, f.voterHash, f.govActionTxId, f.govActionIndex].join(
    '|',
  );
const delegationKey = (f: DelegationFact) => `${f.txHash}|${f.ordinal}`;
const later = (
  a: { slot: number; txIndex: number; ordinal?: number },
  b: { slot: number; txIndex: number; ordinal?: number },
) =>
  a.slot - b.slot ||
  a.txIndex - b.txIndex ||
  (a.ordinal ?? 0) - (b.ordinal ?? 0);

/** Code-unit order, so tallies compare identically whatever the locale. */
const compareText = (a: string, b: string) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/** Counts only each voter's latest vote per action and each credential's latest delegation. */
export function tallyFacts(facts: FactSet): Tallies {
  const votes = new Map<string, VoteFact>();
  for (const f of facts.votes) {
    const id = `${f.voterType}|${f.voterHash}|${f.govActionTxId}#${f.govActionIndex}`;
    const seen = votes.get(id);
    if (!seen || later(f, seen) > 0) votes.set(id, f);
  }
  const delegations = new Map<string, DelegationFact>();
  for (const f of facts.delegations) {
    const seen = delegations.get(f.stakeCredential);
    if (!seen || later(f, seen) > 0) delegations.set(f.stakeCredential, f);
  }
  const count = <K extends string>(keys: K[]) => {
    const totals = new Map<K, number>();
    for (const k of keys) totals.set(k, (totals.get(k) ?? 0) + 1);
    return [...totals].sort(([a], [b]) => compareText(a, b));
  };
  return {
    votes: count(
      [...votes.values()].map(
        (f) =>
          `${f.govActionTxId}#${f.govActionIndex}|${f.voterType}|${f.vote}`,
      ),
    ).map(([k, n]) => {
      const [action, voterType, vote] = k.split('|');
      return { action, voterType, vote, count: n };
    }),
    delegations: count([...delegations.values()].map((f) => f.target)).map(
      ([target, n]) => ({ target, count: n }),
    ),
  };
}

const VOTE_COLUMNS = `block_hash AS "blockHash", slot::float8 AS slot, tx_hash AS "txHash",
  tx_index AS "txIndex", voter_type AS "voterType", voter_hash AS "voterHash",
  gov_action_tx_id AS "govActionTxId", gov_action_index AS "govActionIndex", vote`;
const DELEGATION_FACT_COLUMNS = `block_hash AS "blockHash", slot::float8 AS slot, tx_hash AS "txHash",
  tx_index AS "txIndex", ordinal, stake_credential AS "stakeCredential"`;
const DELEGATION_COLUMNS = `${DELEGATION_FACT_COLUMNS},
  CASE WHEN drep_type IN ('KeyHash','ScriptHash') THEN COALESCE(drep_id, drep_hash) ELSE drep_type END AS target`;

async function readFacts(
  m: EntityManager,
  s: string,
  blocks?: string[],
): Promise<FactSet> {
  const where = blocks ? 'WHERE block_hash = ANY($1)' : '';
  const params = blocks ? [blocks] : [];
  return {
    votes: await m.query<VoteFact[]>(
      `SELECT ${VOTE_COLUMNS} FROM ${s}.votes ${where}`,
      params,
    ),
    delegations: await m.query<DelegationFact[]>(
      `SELECT ${DELEGATION_COLUMNS} FROM ${s}.vote_delegations ${where}`,
      params,
    ),
  };
}

function groupByBlock<T extends { blockHash: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.blockHash);
    if (group) group.push(item);
    else groups.set(item.blockHash, [item]);
  }
  return groups;
}

const snapshotRead = <T>(
  db: DataSource,
  work: (m: EntityManager) => Promise<T>,
): Promise<T> => db.transaction('REPEATABLE READ', work);

/** Journal entries after `after`, with the facts their blocks hold in the same snapshot. */
export function readChanges(
  shadow: DataSource,
  schema: string,
  after: string,
  limit = 500,
): Promise<JournalChange[]> {
  const s = shadowSchema(schema);
  return snapshotRead(shadow, async (m) => {
    const entries = await m.query<
      { seq: string; op: 'apply' | 'revert'; block: string }[]
    >(
      `SELECT j.seq::text AS seq, j.op, j.block_hash AS block FROM ${s}.journal j
         WHERE j.seq > $1 ORDER BY j.seq LIMIT $2`,
      [after, limit],
    );
    const applied = [
      ...new Set(entries.filter((e) => e.op === 'apply').map((e) => e.block)),
    ];
    const facts = applied.length
      ? await readFacts(m, s, applied)
      : { votes: [], delegations: [] };
    const votes = groupByBlock(facts.votes);
    const delegations = groupByBlock(facts.delegations);
    return entries.map((e) => ({
      seq: e.seq,
      op: e.op,
      blockHash: e.block,
      votes: e.op === 'apply' ? (votes.get(e.block) ?? []) : [],
      delegations: e.op === 'apply' ? (delegations.get(e.block) ?? []) : [],
    }));
  });
}

/** Every current shadow fact plus the journal position they reflect, from one snapshot. */
export function readSnapshot(
  shadow: DataSource,
  schema: string,
): Promise<FactSet & { seq: string }> {
  const s = shadowSchema(schema);
  return snapshotRead(shadow, async (m) => ({
    seq: await journalHead(m, s),
    ...(await readFacts(m, s)),
  }));
}

async function journalHead(
  q: DataSource | EntityManager,
  s: string,
): Promise<string> {
  const [{ seq }] = await q.query<{ seq: string }[]>(
    `SELECT COALESCE(MAX(seq),0)::text AS seq FROM ${s}.journal`,
  );
  return seq;
}

/** Replaces the analytical store with the canonical shadow state at one journal position. */
export async function rebuildAnalytics(
  shadow: DataSource,
  schema: string,
  store: AnalyticsStore,
): Promise<string> {
  const snapshot = await readSnapshot(shadow, schema);
  await store.replace(snapshot, snapshot.seq);
  return snapshot.seq;
}

export async function catchUpAnalytics(
  shadow: DataSource,
  schema: string,
  store: AnalyticsStore,
  batchSize = 500,
): Promise<{ seq: string; changes: number; rebuilt: boolean }> {
  let seq = await store.checkpoint();
  // A store ahead of the journal followed a shadow that was since re-initialised (the remedy
  // for an unrecoverable rollback); its facts no longer match any journal position.
  const head = await journalHead(shadow, shadowSchema(schema));
  if (seq === null || BigInt(seq) > BigInt(head))
    return {
      seq: await rebuildAnalytics(shadow, schema, store),
      changes: 0,
      rebuilt: true,
    };
  let changes = 0;
  for (;;) {
    const batch = await readChanges(shadow, schema, seq, batchSize);
    if (!batch.length) return { seq, changes, rebuilt: false };
    await store.apply(batch, batch[batch.length - 1].seq);
    seq = batch[batch.length - 1].seq;
    changes += batch.length;
  }
}

/** Compares analytical answers with the canonical shadow at the same journal position. */
export async function reconcileAnalytics(
  shadow: DataSource,
  schema: string,
  store: AnalyticsStore,
): Promise<{ status: 'match' | 'mismatch' | 'lagging'; seq: string }> {
  const snapshot = await readSnapshot(shadow, schema);
  const seq = await store.checkpoint();
  if (seq !== snapshot.seq) return { status: 'lagging', seq: snapshot.seq };
  const same =
    JSON.stringify(tallyFacts(snapshot)) ===
    JSON.stringify(await store.tallies());
  return { status: same ? 'match' : 'mismatch', seq: snapshot.seq };
}

/** Applies changes to keyed fact maps; shared by the in-memory store and tests. */
export function applyChanges(
  target: FactSet,
  changes: JournalChange[],
): FactSet {
  const votes = new Map(target.votes.map((f) => [voteKey(f), f]));
  const delegations = new Map(
    target.delegations.map((f) => [delegationKey(f), f]),
  );
  for (const c of changes) {
    if (c.op === 'revert') {
      for (const [k, f] of votes)
        if (f.blockHash === c.blockHash) votes.delete(k);
      for (const [k, f] of delegations)
        if (f.blockHash === c.blockHash) delegations.delete(k);
      continue;
    }
    for (const f of c.votes) votes.set(voteKey(f), f);
    for (const f of c.delegations) delegations.set(delegationKey(f), f);
  }
  return { votes: [...votes.values()], delegations: [...delegations.values()] };
}

/** PostgreSQL analytical projection: facts and checkpoint commit together. */
export class PostgresAnalyticsStore implements AnalyticsStore {
  private readonly s: string;
  constructor(
    private readonly db: DataSource,
    schema: string,
  ) {
    this.s = shadowSchema(schema);
  }

  async init(): Promise<void> {
    const s = this.s;
    await this.db.query(`CREATE SCHEMA IF NOT EXISTS ${s};
      CREATE TABLE IF NOT EXISTS ${s}.checkpoint (id boolean PRIMARY KEY DEFAULT true CHECK (id), seq bigint NOT NULL);
      CREATE TABLE IF NOT EXISTS ${s}.vote_facts (block_hash text NOT NULL, slot bigint NOT NULL,
        tx_hash text NOT NULL, tx_index integer NOT NULL, voter_type text NOT NULL, voter_hash text NOT NULL,
        gov_action_tx_id text NOT NULL, gov_action_index integer NOT NULL, vote text NOT NULL,
        PRIMARY KEY (tx_hash, voter_type, voter_hash, gov_action_tx_id, gov_action_index));
      CREATE TABLE IF NOT EXISTS ${s}.delegation_facts (block_hash text NOT NULL, slot bigint NOT NULL,
        tx_hash text NOT NULL, tx_index integer NOT NULL, ordinal integer NOT NULL,
        stake_credential text NOT NULL, target text NOT NULL, PRIMARY KEY (tx_hash, ordinal));
      CREATE INDEX IF NOT EXISTS vote_facts_block ON ${s}.vote_facts (block_hash);
      CREATE INDEX IF NOT EXISTS delegation_facts_block ON ${s}.delegation_facts (block_hash);`);
  }

  async checkpoint(): Promise<string | null> {
    const [row] = await this.db.query<{ seq: string }[]>(
      `SELECT seq::text FROM ${this.s}.checkpoint`,
    );
    return row?.seq ?? null;
  }

  private async insert(m: EntityManager, facts: FactSet) {
    const s = this.s;
    for (const f of facts.votes)
      await m.query(
        `INSERT INTO ${s}.vote_facts VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (tx_hash, voter_type, voter_hash, gov_action_tx_id, gov_action_index)
         DO UPDATE SET block_hash=EXCLUDED.block_hash, slot=EXCLUDED.slot, tx_index=EXCLUDED.tx_index, vote=EXCLUDED.vote`,
        [
          f.blockHash,
          f.slot,
          f.txHash,
          f.txIndex,
          f.voterType,
          f.voterHash,
          f.govActionTxId,
          f.govActionIndex,
          f.vote,
        ],
      );
    for (const f of facts.delegations)
      await m.query(
        `INSERT INTO ${s}.delegation_facts VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (tx_hash, ordinal) DO UPDATE SET block_hash=EXCLUDED.block_hash,
           slot=EXCLUDED.slot, tx_index=EXCLUDED.tx_index, stake_credential=EXCLUDED.stake_credential, target=EXCLUDED.target`,
        [
          f.blockHash,
          f.slot,
          f.txHash,
          f.txIndex,
          f.ordinal,
          f.stakeCredential,
          f.target,
        ],
      );
  }

  private setSeq(m: EntityManager, seq: string) {
    return m.query(
      `INSERT INTO ${this.s}.checkpoint (seq) VALUES ($1) ON CONFLICT (id) DO UPDATE SET seq=EXCLUDED.seq`,
      [seq],
    );
  }

  /** One writer per projection; a batch read before another writer moved the checkpoint is refused. */
  private write(work: (m: EntityManager) => Promise<void>) {
    return this.db.transaction(async (m) => {
      await lockSingleWriter(
        m,
        `adder-analytics:${this.s}`,
        `analytics ${this.s}`,
      );
      await work(m);
    });
  }

  apply(changes: JournalChange[], seq: string): Promise<void> {
    const s = this.s;
    return this.write(async (m) => {
      const [current] = await m.query<{ seq: string }[]>(
        `SELECT seq::text FROM ${s}.checkpoint`,
      );
      const first = changes[0]?.seq ?? seq;
      if (current && BigInt(current.seq) >= BigInt(first))
        throw new ShadowBusyError(
          `analytics ${s} is already at journal ${current.seq}; this batch starts at ${first}`,
        );
      for (const c of changes) {
        if (c.op === 'revert') {
          await m.query(`DELETE FROM ${s}.vote_facts WHERE block_hash=$1`, [
            c.blockHash,
          ]);
          await m.query(
            `DELETE FROM ${s}.delegation_facts WHERE block_hash=$1`,
            [c.blockHash],
          );
        } else await this.insert(m, c);
      }
      await this.setSeq(m, seq);
    });
  }

  replace(facts: FactSet, seq: string): Promise<void> {
    const s = this.s;
    return this.write(async (m) => {
      await m.query(`TRUNCATE ${s}.vote_facts, ${s}.delegation_facts`);
      await this.insert(m, facts);
      await this.setSeq(m, seq);
    });
  }

  async tallies(): Promise<Tallies> {
    const s = this.s;
    return tallyFacts({
      votes: await this.db.query<VoteFact[]>(
        `SELECT ${VOTE_COLUMNS} FROM ${s}.vote_facts`,
      ),
      delegations: await this.db.query<DelegationFact[]>(
        `SELECT ${DELEGATION_FACT_COLUMNS}, target FROM ${s}.delegation_facts`,
      ),
    });
  }
}
