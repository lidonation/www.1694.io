import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { DataSource } from 'typeorm';
import { drepCredentialKey } from './governance-identity';
import { shadowSchema } from './shadow-store';
import {
  assertReadBounds,
  governanceReadPoint,
  isLoopbackHost,
} from './governance-read';
import type {
  GovernanceGeneration,
  GovernanceReadParameters,
  GovernanceReadPoint,
} from './governance-read.types';

export interface ColumnarGovernanceFact {
  kind: string;
  entity: string;
  slot: string;
  tx_index: number;
  ordinal: number;
  target: string;
  action_tx: string;
  action_index: number;
  voter_type: string;
  vote: string;
  payload: string;
}

/** A local, disposable candidate only. No raw-event sink, cross-store transaction or live dependency. */
export class ClickHouseGovernance {
  readonly database: string;
  private readonly url: URL;
  constructor(url: string, schema: string) {
    this.url = new URL(url);
    if (
      !['http:', 'https:'].includes(this.url.protocol) ||
      !isLoopbackHost(this.url.hostname)
    )
      throw new Error(
        'columnar experiment requires an isolated loopback endpoint',
      );
    this.database = shadowSchema(`adder_read_${schema}`);
  }

  async request(
    query: string,
    params: Record<string, string> = {},
    body?: string,
  ): Promise<string> {
    const url = new URL(this.url);
    url.searchParams.set('query', query);
    url.searchParams.set('max_threads', '2');
    url.searchParams.set('max_memory_usage', '536870912');
    for (const [k, v] of Object.entries(params))
      url.searchParams.set(`param_${k}`, v);
    const response = await fetch(url, {
      method: 'POST',
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
    });
    const text = await response.text();
    if (!response.ok)
      throw new Error(`ClickHouse ${response.status}: ${text.slice(0, 1000)}`);
    return text;
  }

  async init(): Promise<void> {
    const d = this.database;
    await this.request(`CREATE DATABASE IF NOT EXISTS ${d}`);
    await this.request(`CREATE TABLE IF NOT EXISTS ${d}.facts (
      generation UUID,kind LowCardinality(String),entity String,slot UInt64,tx_index UInt32,ordinal UInt32,
      target String,action_tx String,action_index UInt32,voter_type LowCardinality(String),vote LowCardinality(String),payload String
    ) ENGINE=MergeTree ORDER BY (generation,kind,entity,slot,tx_index,ordinal)`);
    await this
      .request(`CREATE TABLE IF NOT EXISTS ${d}.generations(generation UUID,point String,min_slot UInt64)
      ENGINE=MergeTree ORDER BY generation`);
  }

  /** A random generation is written once. Failed partial inserts are unreachable until explicitly published. */
  async stage(facts: ColumnarGovernanceFact[]): Promise<string> {
    const generation = randomUUID();
    for (let i = 0; i < facts.length; i += 1000) {
      const batch = facts
        .slice(i, i + 1000)
        .map((f) => JSON.stringify({ generation, ...f }))
        .join('\n');
      await this.request(
        `INSERT INTO ${this.database}.facts FORMAT JSONEachRow`,
        {},
        batch,
      );
    }
    return generation;
  }

  async publish(
    generation: string,
    point: GovernanceReadPoint,
    minSlot: string,
  ): Promise<void> {
    await this.request(
      `INSERT INTO ${this.database}.generations FORMAT JSONEachRow`,
      {},
      JSON.stringify({
        generation,
        point: JSON.stringify(point),
        min_slot: minSlot,
      }),
    );
  }

  async read(
    generation: string,
    p: GovernanceReadParameters,
  ): Promise<GovernanceGeneration> {
    assertReadBounds(p);
    const params = {
      generation,
      slot: String(p.slot),
      stake: p.stakeCredential,
      search: p.search.toLowerCase(),
      limit: String(p.limit),
    };
    const manifest = JSON.parse(
      (await this.request(
        `SELECT point,toString(min_slot) AS min_slot FROM ${this.database}.generations
      WHERE generation={generation:UUID} FORMAT JSONEachRow`,
        params,
      )) || 'null',
    ) as { point: string; min_slot: string } | null;
    if (!manifest) throw new Error('unpublished generation');
    const point = JSON.parse(manifest.point) as GovernanceReadPoint;
    if (
      point.slot === null ||
      p.slot > Number(point.slot) ||
      p.slot < Number(manifest.min_slot)
    )
      throw new Error(
        'requested slot is outside this generation canonical range',
      );
    // Rank one fact family at a time, carrying only the columns its answer reads.
    const latest = (kind: 'vote' | 'delegation' | 'drep', columns: string) =>
      `SELECT ${columns},row_number() OVER (PARTITION BY entity ORDER BY slot DESC,tx_index DESC,ordinal DESC) AS rank
      FROM ${this.database}.facts WHERE generation={generation:UUID} AND kind='${kind}' AND slot<={slot:UInt64}`;
    const rows = async (q: string): Promise<Record<string, unknown>[]> => {
      const raw = await this.request(`${q} FORMAT JSONEachRow`, params);
      return raw.trim()
        ? raw
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line) as Record<string, unknown>)
        : [];
    };
    return {
      point,
      answers: {
        directory:
          await rows(`WITH d AS (SELECT target FROM (${latest('delegation', 'entity,target,payload')}) WHERE rank=1
          AND JSONExtractString(payload,'drep_type') IN ('KeyHash','ScriptHash'))
        SELECT r.entity AS drep_id,JSONExtractString(r.payload,'certificate_type') AS certificate_type,
          JSONExtract(r.payload,'anchor_url','Nullable(String)') AS anchor_url,
          JSONExtract(r.payload,'anchor_hash','Nullable(String)') AS anchor_hash,
          toString(ifNull(c.n,0)) AS delegators
        FROM (SELECT * FROM (${latest('drep', 'entity,payload')}) WHERE rank=1) r
        LEFT JOIN (SELECT target,count() AS n FROM d GROUP BY target) c ON c.target=r.entity
        WHERE position(lowerUTF8(r.entity),{search:String})>0 ORDER BY drep_id LIMIT {limit:UInt32}`),
        proposalVotes:
          await rows(`SELECT action_tx AS gov_action_tx_id,action_index AS gov_action_index,
        voter_type,vote,toString(count()) AS count
        FROM (${latest('vote', 'entity,action_tx,action_index,voter_type,vote')}) WHERE rank=1
        GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`),
        delegationHistory: (
          await rows(`SELECT payload FROM ${this.database}.facts WHERE generation={generation:UUID}
        AND kind='delegation' AND entity={stake:String} AND slot<={slot:UInt64} ORDER BY slot,tx_index,ordinal`)
        ).map((r) => {
          if (typeof r.payload !== 'string')
            throw new Error('invalid columnar payload');
          const f = JSON.parse(r.payload) as Record<string, unknown>;
          return Object.fromEntries(
            [
              'stake_credential',
              'drep_type',
              'drep_id',
              'slot',
              'tx_hash',
              'tx_index',
              'ordinal',
              'deposit',
              'pool_key_hash',
            ].map((k) => [k, f[k]]),
          );
        }),
      },
    };
  }

  async drop(): Promise<void> {
    await this.request(`DROP DATABASE IF EXISTS ${this.database} SYNC`);
  }
}

/** Snapshot all families in one repeatable-read transaction; exact numerics become text before JSON. */
export async function rebuildGovernanceColumnar(
  db: DataSource,
  schema: string,
  ch: ClickHouseGovernance,
): Promise<string> {
  const s = shadowSchema(schema);
  const snapshot = await db.transaction('REPEATABLE READ', async (m) => {
    const point = await governanceReadPoint(m, s);
    const [start] = await m.query<{ slot: string }[]>(
      `SELECT MIN(slot)::text AS slot FROM ${s}.blocks`,
    );
    const facts: ColumnarGovernanceFact[] = [];
    const definitions = [
      {
        kind: 'vote',
        table: 'votes',
        // Replaced below by the checksum-validated voter identity, as in PostgreSQL reads.
        key: "''",
        ordinal: '0',
        target: 'voter_id',
        action: 'gov_action_tx_id',
        index: 'gov_action_index',
        voter: 'voter_type',
        vote: 'vote',
        amounts: '',
      },
      {
        kind: 'delegation',
        table: 'vote_delegations',
        key: 'stake_credential',
        ordinal: 'ordinal',
        target: `COALESCE(drep_id,'')`,
        amounts: `,'deposit',deposit::text`,
      },
      {
        kind: 'drep',
        table: 'drep_certificates',
        key: 'drep_id',
        ordinal: 'ordinal',
        amounts: `,'deposit',deposit::text`,
      },
      {
        kind: 'proposal',
        table: 'proposals',
        key: `tx_hash||'#'||proposal_index`,
        ordinal: 'proposal_index',
        amounts: `,'deposit',deposit::text`,
      },
      {
        kind: 'committee',
        table: 'committee_certificates',
        key: 'cold_credential',
        ordinal: 'ordinal',
        amounts: '',
      },
    ];
    for (const def of definitions) {
      const rows = await m.query<ColumnarGovernanceFact[]>(
        `SELECT $1::text AS kind,${def.key} AS entity,slot::text,
        tx_index,${def.ordinal} AS ordinal,${def.target ?? "''"} AS target,${def.action ?? "''"} AS action_tx,
        ${def.index ?? '0'} AS action_index,${def.voter ?? "''"} AS voter_type,${def.vote ?? "''"} AS vote,
        (to_jsonb(t)||jsonb_build_object('slot',slot::text${def.amounts}))::text AS payload FROM ${s}.${def.table} t`,
        [def.kind],
      );
      // Spreading a whole family into push() overflows the argument limit on large histories.
      for (const row of rows) facts.push(row);
    }
    for (const fact of facts) {
      if (fact.kind !== 'vote') continue;
      const payload = JSON.parse(fact.payload) as {
        voter_id: string;
        voter_hash: string;
      };
      const credential =
        drepCredentialKey(payload.voter_id, payload.voter_hash) ??
        `${payload.voter_hash}|${payload.voter_id}`;
      fact.entity = [
        fact.voter_type,
        credential,
        fact.action_tx,
        fact.action_index,
      ].join('|');
    }
    return { point, facts, minSlot: start.slot };
  });
  const generation = await ch.stage(snapshot.facts);
  await ch.publish(generation, snapshot.point, snapshot.minSlot);
  return generation;
}

/** A mismatch or a different canonical point prohibits a performance recommendation. */
export function compareGovernanceAnswers(
  a: GovernanceGeneration,
  b: GovernanceGeneration,
): boolean {
  return (
    a.point.seq === b.point.seq &&
    a.point.blockHash === b.point.blockHash &&
    a.point.slot === b.point.slot &&
    isDeepStrictEqual(a.answers, b.answers)
  );
}
