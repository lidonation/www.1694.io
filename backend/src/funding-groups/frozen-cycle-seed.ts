import type { EntityManager } from 'typeorm';
import {
  freezeFingerprint,
  frozenCycleSeed,
  frozenCycleMeasurement,
  normalizePowers,
  renderFrozenCycleSeed,
  type FrozenCycleSeed,
} from './frozen-cycle-seed.contract';

type Queryable = Pick<EntityManager, 'query'>;
/** Intersect 2025 ballot: the one approved legacy-final (uncertified) exception. */
export const LEGACY_FINAL_BALLOT = '680d1b63565577986442d123';
const utc = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ${column}`;

function verify(seed: FrozenCycleSeed) {
  if (freezeFingerprint(seed) !== seed.certification.fingerprint)
    throw new Error(
      `Frozen cycle ${seed.group}/${seed.cycle}: fingerprint mismatch`,
    );
  const { certification, results, source, proposals } = seed;
  const ballotCount = proposals.filter(
    (row) => row.ballot_proposal_id !== null,
  ).length;
  const complete =
    ballotCount === source.ballot_voting.proposalCount &&
    results.length === ballotCount;
  const consistent =
    certification.basis === 'legacy-final'
      ? seed.ballot === LEGACY_FINAL_BALLOT &&
        results.every((row) => row.certified_at === null)
      : results.every(
          (row) =>
            row.certified_snapshot_id === certification.snapshot &&
            row.certified_version === certification.version &&
            row.certified_at !== null,
        ) &&
        Math.max(
          ...results.map((row) => Date.parse(row.certified_at ?? '')),
        ) === Date.parse(certification.at);
  if (!complete || !consistent)
    throw new Error(
      `Frozen cycle ${seed.group}/${seed.cycle}: inconsistent certification provenance`,
    );
}

export async function readFrozenCycle(
  db: Queryable,
  group: string,
  cycle: string,
  submittedNotImported: number,
): Promise<FrozenCycleSeed> {
  const key = [group, cycle];
  const [stored] = await db.query<
    {
      ballot_id: string;
      certification: unknown;
    }[]
  >(
    `SELECT ballot_id, certification, module_vote_id, module_vote_slug, ballot_voting,
      ${utc('frozen_at')}, ${utc('last_success_at')}
     FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2
       AND frozen_at IS NOT NULL AND certification IS NOT NULL`,
    key,
  );
  if (!stored)
    throw new Error(
      `Cycle ${key.join('/')} has no certified or legacy-final freeze`,
    );
  const { ballot_id: ballot, certification, ...source } = stored;
  const proposals: unknown[] = await db.query(
    `SELECT module_proposal_id, ballot_proposal_id, payload, content_hash, withdrawn,
      ${utc('upstream_updated_at')}, ${utc('read_at')}
     FROM budget_upstream_proposal WHERE group_slug=$1 AND cycle_slug=$2
     ORDER BY COALESCE(module_proposal_id,ballot_proposal_id) COLLATE "C"`,
    key,
  );
  const results: unknown[] = await db.query(
    `SELECT ballot_proposal_id, options, participation, certified_snapshot_id, certified_version,
      ${utc('certified_at')}, ${utc('read_at')}
     FROM budget_upstream_result WHERE group_slug=$1 AND cycle_slug=$2
     ORDER BY ballot_proposal_id COLLATE "C"`,
    key,
  );
  const votes: unknown[] = await db.query(
    `SELECT drep_id, proposal_id, vote, trim_scale(voting_power)::text AS voting_power, ${utc('read_at')}
     FROM budget_upstream_voter_vote WHERE group_slug=$1 AND cycle_slug=$2
     ORDER BY drep_id COLLATE "C", proposal_id COLLATE "C"`,
    key,
  );
  const seed = frozenCycleSeed.parse(
    normalizePowers({
      format: 1,
      group,
      cycle,
      ballot,
      certification,
      source,
      proposals,
      results,
      votes,
      submittedNotImported,
    }),
  );
  verify(seed);
  return seed;
}

/** Apply in a transaction. Never replace live rows or disable the immutable-row triggers. */
export async function loadFrozenCycle(
  db: Queryable,
  input: unknown,
): Promise<boolean> {
  const seed = frozenCycleSeed.parse(input);
  verify(seed);
  const {
    group,
    cycle,
    ballot,
    source,
    certification,
    proposals,
    results,
    votes,
    submittedNotImported,
  } = seed;
  const key = [group, cycle];
  const name = key.join('/');
  const [registered] = await db.query<unknown[]>(
    `SELECT 1 FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug
     WHERE c.group_slug=$1 AND c.slug=$2 AND g.record->'mechanism'->>'kind'='drep-poll' FOR UPDATE OF c`,
    key,
  );
  if (!registered)
    throw new Error(
      `Frozen seed ${name} requires a registered DRep poll cycle`,
    );
  const [existing] = await db.query<
    {
      ballot_id: string | null;
      module_vote_slug: string | null;
      module_vote_id: string | null;
      frozen: boolean;
    }[]
  >(
    `SELECT ballot_id, module_vote_slug, module_vote_id, frozen_at IS NOT NULL AS frozen
     FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2 FOR UPDATE`,
    key,
  );
  if (existing?.frozen) {
    const stored = await readFrozenCycle(
      db,
      group,
      cycle,
      submittedNotImported,
    );
    if (stored.certification.fingerprint !== certification.fingerprint)
      throw new Error(`Frozen cycle ${name}: existing fingerprint mismatch`);
    return false;
  }
  if (
    (existing?.ballot_id && existing.ballot_id !== ballot) ||
    (existing?.module_vote_slug &&
      existing.module_vote_slug !== source.module_vote_slug) ||
    (existing?.module_vote_id &&
      existing.module_vote_id !== source.module_vote_id)
  )
    throw new Error(
      `Frozen seed ${name} conflicts with the registered upstream source`,
    );

  const [{ occupied }] = await db.query<{ occupied: boolean }[]>(
    `SELECT EXISTS (SELECT 1 FROM budget_upstream_proposal WHERE group_slug=$1 AND cycle_slug=$2) AS occupied`,
    key,
  );
  if (occupied)
    throw new Error(`Frozen seed ${name} cannot replace unfrozen rows`);
  await db.query(
    `INSERT INTO budget_upstream_source (group_slug,cycle_slug,ballot_id,module_vote_slug,module_vote_id)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (group_slug,cycle_slug) DO UPDATE
     SET ballot_id=EXCLUDED.ballot_id,module_vote_slug=EXCLUDED.module_vote_slug,module_vote_id=EXCLUDED.module_vote_id`,
    [...key, ballot, source.module_vote_slug, source.module_vote_id],
  );
  await db.query(
    `INSERT INTO budget_upstream_proposal (group_slug,cycle_slug,module_proposal_id,ballot_proposal_id,payload,content_hash,withdrawn,upstream_updated_at,read_at)
     SELECT $1,$2,p.* FROM jsonb_to_recordset($3::jsonb) AS p(module_proposal_id text,ballot_proposal_id text,
       payload jsonb,content_hash text,withdrawn boolean,upstream_updated_at timestamptz,read_at timestamptz)`,
    [...key, JSON.stringify(proposals)],
  );
  await db.query(
    `INSERT INTO budget_upstream_result (group_slug,cycle_slug,state,ballot_proposal_id,options,participation,certified_snapshot_id,certified_version,certified_at,read_at)
     SELECT $1,$2,CASE WHEN r.certified_at IS NULL THEN 'live' ELSE 'certified' END,r.*
     FROM jsonb_to_recordset($3::jsonb) AS r(ballot_proposal_id text,options jsonb,participation jsonb,
       certified_snapshot_id text,certified_version integer,certified_at timestamptz,read_at timestamptz)`,
    [...key, JSON.stringify(results)],
  );
  await db.query(
    `INSERT INTO budget_upstream_voter_vote (group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
     SELECT $1,$2,$3,v.* FROM jsonb_to_recordset($4::jsonb) AS v(drep_id text,proposal_id text,
       vote jsonb,voting_power numeric,read_at timestamptz)`,
    [...key, ballot, JSON.stringify(votes)],
  );
  await db.query(
    `UPDATE funding_cycles SET record=jsonb_set(
       CASE WHEN jsonb_typeof(record->'proposalList')='object' THEN
         jsonb_set(record,'{proposalList,submittedNotImported}',$3::jsonb)
       ELSE record END,'{state}','"closed"') WHERE group_slug=$1 AND slug=$2`,
    [...key, JSON.stringify(frozenCycleMeasurement(seed))],
  );
  await db.query(
    `UPDATE budget_upstream_source SET frozen_at=$3,last_success_at=$4,ballot_voting=$5::jsonb,certification=$6::jsonb,
       last_error=NULL,last_attempt_at=NULL,etags='{}',voter_sync=NULL
     WHERE group_slug=$1 AND cycle_slug=$2`,
    [
      ...key,
      source.frozen_at,
      source.last_success_at,
      JSON.stringify(source.ballot_voting),
      JSON.stringify(certification),
    ],
  );
  const replayed = await readFrozenCycle(
    db,
    group,
    cycle,
    submittedNotImported,
  );
  if (renderFrozenCycleSeed(replayed) !== renderFrozenCycleSeed(seed))
    throw new Error(
      `Frozen seed ${name}: stored data differs from canonical export`,
    );
  return true;
}
