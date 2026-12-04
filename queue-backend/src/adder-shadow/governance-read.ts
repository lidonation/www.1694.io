import { DataSource, EntityManager } from 'typeorm';
import { PREVIEW_NETWORK_MAGIC } from './adder-events';
import { governanceIdentityDdl } from './governance-identity';
import { lockSingleWriter, shadowSchema } from './shadow-store';
import type {
  GovernanceGeneration,
  GovernanceReadParameters,
  GovernanceReadPoint,
} from './governance-read.types';

/** Experiment endpoints (PostgreSQL CLI, ClickHouse candidate) must stay on this machine. */
export const isLoopbackHost = (hostname: string): boolean =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);

/** Shared read bounds for every candidate store, so they answer the same bounded question. */
export function assertReadBounds(p: GovernanceReadParameters): void {
  if (
    !Number.isSafeInteger(p.slot) ||
    p.slot < 0 ||
    !Number.isInteger(p.limit) ||
    p.limit < 1 ||
    p.limit > 1000
  )
    throw new Error('invalid read bounds');
}

/** Case-insensitive substring search with LIKE wildcards escaped (paired with ESCAPE '\\'). */
export const searchPattern = (search: string): string =>
  `%${search.replace(/[\\%_]/g, '\\$&')}%`;

const latestDelegations = (
  s: string,
  slot: string,
) => `SELECT DISTINCT ON (stake_credential) * FROM ${s}.vote_delegations
  WHERE slot<=${slot} ORDER BY stake_credential,slot DESC,tx_index DESC,ordinal DESC`;
const voterKey = (s: string) =>
  `COALESCE(${s}.read_drep_identity(voter_id,voter_hash),voter_hash||'|'||voter_id)`;
const latestVotes = (
  s: string,
  slot: string,
) => `SELECT DISTINCT ON (voter_type,${voterKey(s)},gov_action_tx_id,gov_action_index) * FROM ${s}.votes
  WHERE slot<=${slot} ORDER BY voter_type,${voterKey(s)},gov_action_tx_id,gov_action_index,slot DESC,tx_index DESC`;
const latestDreps = (
  s: string,
  slot: string,
) => `SELECT DISTINCT ON (drep_id) * FROM ${s}.drep_certificates
  WHERE slot<=${slot} ORDER BY drep_id,slot DESC,tx_index DESC,ordinal DESC`;

/**
 * Current-delegate's voting history, NOT a reconstruction of delegator voting power.
 * Votes are looked up per delegated DRep hash (read_votes_latest prefix) so the
 * checksum decoder runs only on that DRep's votes, not on every vote at the slot.
 */
export function relationshipQuery(schema: string): string {
  const s = shadowSchema(schema);
  return `WITH d AS (${latestDelegations(s, '$2')})
    SELECT d.stake_credential,d.drep_type,d.drep_id,v.vote,v.tx_hash AS vote_tx_hash,
      v.slot::text AS vote_slot,v.gov_action_tx_id,v.gov_action_index,p.proposal_index,p.action_type
    FROM d CROSS JOIN LATERAL (
      SELECT DISTINCT ON (gov_action_tx_id,gov_action_index) * FROM ${s}.votes
      WHERE voter_type='DRep' AND voter_hash=d.drep_hash AND slot<=$2
        AND ${s}.read_drep_identity(voter_id,voter_hash)=d.drep_type||':'||d.drep_hash
      ORDER BY gov_action_tx_id,gov_action_index,slot DESC,tx_index DESC) v
    LEFT JOIN ${s}.proposals p ON p.tx_hash=v.gov_action_tx_id AND p.proposal_index=v.gov_action_index AND p.slot<=$2
    WHERE d.stake_credential=$1 AND d.drep_type IN ('KeyHash','ScriptHash')
      AND d.drep_id IS NOT NULL AND d.drep_id<>''
    ORDER BY v.gov_action_tx_id,v.gov_action_index`;
}

/** Typed previous-action references only; unknown payloads do not create speculative edges. */
export function lineageQuery(schema: string): string {
  const s = shadowSchema(schema);
  return `WITH RECURSIVE p AS (
    SELECT *, CASE action_type
      WHEN 'ParameterChange' THEN action_data#>'{parameterChange,prevActionId}'
      WHEN 'HardForkInitiation' THEN action_data#>'{hardForkInitiation,prevActionId}'
      WHEN 'NoConfidence' THEN action_data#>'{noConfidence,prevActionId}'
      WHEN 'UpdateCommittee' THEN action_data#>'{updateCommittee,prevActionId}'
      WHEN 'NewConstitution' THEN action_data#>'{newConstitution,prevActionId}' END AS prev
    FROM ${s}.proposals WHERE slot<=$3
  ), walk AS (
    SELECT $1::text AS tx_hash,$2::integer AS proposal_index,0 AS depth,
      ARRAY[$1::text||'#'||$2::text] AS path,false AS cycle
    UNION ALL
    SELECT p.prev->>'transactionId',(p.prev->>'govActionIdx')::integer,w.depth+1,
      w.path||(p.prev->>'transactionId'||'#'||(p.prev->>'govActionIdx')),
      (p.prev->>'transactionId'||'#'||(p.prev->>'govActionIdx'))=ANY(w.path)
    FROM walk w JOIN p ON p.tx_hash=w.tx_hash AND p.proposal_index=w.proposal_index
    WHERE NOT w.cycle AND w.depth<LEAST($4,100) AND p.prev->>'transactionId' ~ '^[0-9a-f]{64}$'
      AND p.prev->>'govActionIdx' ~ '^[0-9]{1,9}$'
  ) SELECT w.*,p.action_type,p.tx_hash IS NULL AS missing,
      (w.depth=LEAST($4,100) AND p.prev IS NOT NULL) AS truncated
    FROM walk w LEFT JOIN p USING(tx_hash,proposal_index) ORDER BY depth`;
}

export async function initGovernanceReads(
  db: DataSource,
  schema: string,
): Promise<void> {
  const s = shadowSchema(schema);
  await db.query(governanceIdentityDdl(s));
  await db.query(`CREATE INDEX IF NOT EXISTS read_delegation_history ON ${s}.vote_delegations(stake_credential,slot DESC,tx_index DESC,ordinal DESC);
    CREATE INDEX IF NOT EXISTS read_votes_latest ON ${s}.votes(voter_type,voter_hash,voter_id,gov_action_tx_id,gov_action_index,slot DESC,tx_index DESC);
    CREATE INDEX IF NOT EXISTS read_votes_identity_latest ON ${s}.votes(voter_type,(${voterKey(s)}),gov_action_tx_id,gov_action_index,slot DESC,tx_index DESC);
    CREATE INDEX IF NOT EXISTS read_votes_drep ON ${s}.votes(voter_id,slot DESC) WHERE voter_type='DRep';
    CREATE INDEX IF NOT EXISTS read_drep_history ON ${s}.drep_certificates(drep_id,slot DESC,tx_index DESC,ordinal DESC);
    CREATE MATERIALIZED VIEW IF NOT EXISTS ${s}.read_delegations AS ${latestDelegations(s, '9223372036854775807')};
    CREATE MATERIALIZED VIEW IF NOT EXISTS ${s}.read_votes AS ${latestVotes(s, '9223372036854775807')};
    CREATE MATERIALIZED VIEW IF NOT EXISTS ${s}.read_dreps AS ${latestDreps(s, '9223372036854775807')};
    CREATE TABLE IF NOT EXISTS ${s}.read_checkpoint(id boolean PRIMARY KEY DEFAULT true CHECK(id),point jsonb NOT NULL);`);
}

/** Must be called inside a repeatable-read transaction with the facts it identifies. */
export async function governanceReadPoint(
  m: EntityManager,
  schema: string,
): Promise<GovernanceReadPoint> {
  const s = shadowSchema(schema);
  const [row] = await m.query<
    (GovernanceReadPoint & {
      network_magic: number;
      awaiting_resync: boolean;
      halt_reason: string | null;
    })[]
  >(`SELECT b.slot::text AS slot,c.block_hash AS "blockHash",c.updated_at AS "observedAt",
    c.network_magic,c.awaiting_resync,c.halt_reason,
    (SELECT COALESCE(MAX(seq),0)::text FROM ${s}.journal) AS seq
    FROM ${s}.checkpoint c LEFT JOIN ${s}.blocks b USING(block_hash)`);
  if (
    !row ||
    row.network_magic !== PREVIEW_NETWORK_MAGIC ||
    row.awaiting_resync ||
    row.halt_reason
  )
    throw new Error('reads require a healthy Preview canonical checkpoint');
  return {
    seq: row.seq,
    slot: row.slot,
    blockHash: row.blockHash,
    observedAt: new Date(row.observedAt).toISOString(),
  };
}

/** All summary facts and their source point publish in one PostgreSQL transaction. */
export async function refreshGovernanceSummary(
  db: DataSource,
  schema: string,
): Promise<void> {
  const s = shadowSchema(schema);
  await db.transaction('REPEATABLE READ', async (m) => {
    await lockSingleWriter(m, `governance-summary:${s}`, s);
    const point = await governanceReadPoint(m, s);
    for (const table of ['read_delegations', 'read_votes', 'read_dreps'])
      await m.query(`REFRESH MATERIALIZED VIEW ${s}.${table}`);
    await m.query(
      `INSERT INTO ${s}.read_checkpoint(point) VALUES ($1) ON CONFLICT(id) DO UPDATE SET point=EXCLUDED.point`,
      [point],
    );
  });
}

/** Parameterized, bounded directory, proposal vote counts and observed delegation history. */
export function governanceQueries(schema: string, summary = false) {
  const s = shadowSchema(schema);
  const d = summary
    ? `SELECT * FROM ${s}.read_delegations`
    : latestDelegations(s, '$1');
  const v = summary ? `SELECT * FROM ${s}.read_votes` : latestVotes(s, '$1');
  const r = summary ? `SELECT * FROM ${s}.read_dreps` : latestDreps(s, '$1');
  return {
    // Counts are grouped once; a per-row subquery re-ran the latest-delegation scan per DRep.
    // `$1::bigint>=0` keeps $1 typed and bound when summary views make the slot implicit.
    directory: `WITH d AS (${d}),r AS (${r}),c AS (SELECT drep_id,COUNT(*)::text AS delegators FROM d
      WHERE drep_type IN ('KeyHash','ScriptHash') GROUP BY drep_id)
      SELECT r.drep_id,r.certificate_type,r.anchor_url,r.anchor_hash,COALESCE(c.delegators,'0') AS delegators
      FROM r LEFT JOIN c ON c.drep_id=r.drep_id
      WHERE $1::bigint>=0 AND r.drep_id ILIKE $2 ESCAPE '\\' ORDER BY r.drep_id LIMIT $3`,
    proposalVotes: `WITH v AS (${v}) SELECT v.gov_action_tx_id,v.gov_action_index,v.voter_type,v.vote,
      COUNT(*)::text AS count FROM v GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`,
    delegationHistory: `SELECT stake_credential,drep_type,drep_id,slot::text,tx_hash,tx_index,ordinal,
      deposit::text,pool_key_hash FROM ${s}.vote_delegations WHERE slot<=$1 AND stake_credential=$2
      ORDER BY slot,tx_index,ordinal`,
  };
}

export async function readGovernance(
  db: DataSource,
  schema: string,
  p: GovernanceReadParameters,
  summary = false,
): Promise<GovernanceGeneration> {
  const s = shadowSchema(schema);
  assertReadBounds(p);
  return db.transaction('REPEATABLE READ', async (m) => {
    const point = await governanceReadPoint(m, s);
    const [start] = await m.query<{ slot: string }[]>(
      `SELECT MIN(slot)::text AS slot FROM ${s}.blocks`,
    );
    if (
      point.slot === null ||
      p.slot > Number(point.slot) ||
      p.slot < Number(start.slot)
    )
      throw new Error('requested slot is outside the observed canonical range');
    if (summary) {
      const [stored] = await m.query<{ point: GovernanceReadPoint }[]>(
        `SELECT point FROM ${s}.read_checkpoint`,
      );
      if (
        !stored ||
        stored.point.seq !== point.seq ||
        stored.point.blockHash !== point.blockHash ||
        p.slot !== Number(point.slot)
      )
        throw new Error('summary does not reflect requested canonical point');
    }
    const queries = governanceQueries(s, summary);
    const search = searchPattern(p.search);
    return {
      point,
      answers: {
        directory: await m.query<Record<string, unknown>[]>(queries.directory, [
          p.slot,
          search,
          p.limit,
        ]),
        proposalVotes: await m.query(
          queries.proposalVotes,
          summary ? [] : [p.slot],
        ),
        delegationHistory: await m.query<Record<string, unknown>[]>(
          queries.delegationHistory,
          [p.slot, p.stakeCredential],
        ),
      },
    };
  });
}
