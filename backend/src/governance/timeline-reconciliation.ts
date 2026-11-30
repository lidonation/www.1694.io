import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { DataSource, EntityManager } from 'typeorm';
import { resolveTimelineAliases } from './timeline-aliases';
import { TIMELINE_COVERAGE_SOURCES } from '../common/timeline-coverage.contract';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const point = z.strictObject({
  epoch: z.number().int().nonnegative().max(2147483647),
  slot: z.string().regex(/^(0|[1-9]\d{0,18})$/),
  hash,
  time: z.iso.datetime({ offset: true }),
});
const fact = z.record(
  z.string(),
  z.union([z.string(), z.number().finite(), z.boolean(), z.null()]),
);
const coverageRecord = z.strictObject({
  identity: z.string().min(1).max(1024),
  fact,
});
export const coverageManifest = z
  .strictObject({
    version: z.literal(1),
    network: z.enum(['mainnet', 'preview']),
    drepId: z.string().min(1).max(256),
    source: z.enum(TIMELINE_COVERAGE_SOURCES),
    from: point,
    through: point,
    rangeBasis: z.enum(['first_registration', 'earliest_delegation']),
    sourceRevision: z.string().min(1).max(512),
    sourceSha256: hash,
    approvalRef: z.string().min(1).max(512),
    backfillState: z.literal('complete'),
    pagesComplete: z.literal(true),
    unresolvedFailures: z.tuple([]),
    successfulAt: z.iso.datetime({ offset: true }),
    expectedCount: z.number().int().nonnegative().max(2147483647),
    records: z.array(coverageRecord).max(100000),
  })
  .refine(
    (m) =>
      m.from.epoch <= m.through.epoch &&
      BigInt(m.from.slot) <= BigInt(m.through.slot) &&
      BigInt(m.through.slot) <= 9223372036854775807n &&
      m.through.epoch - m.from.epoch <= 10000 &&
      Date.parse(m.from.time) <= Date.parse(m.through.time) &&
      m.expectedCount === m.records.length,
    'Invalid coverage range or count',
  );
/**
 * Operator-facing failure category. Manifest values, SQL detail and parser
 * excerpts are never echoed; only paths, codes and this module's own messages.
 */
export function describeCoverageFailure(error: unknown): string {
  if (error instanceof z.ZodError)
    return `Invalid manifest: ${error.issues
      .slice(0, 20)
      .map((issue) => `${issue.path.join('.') || '(root)'} (${issue.code})`)
      .join(', ')}`;
  if (!(error instanceof Error)) return 'Unknown failure';
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') return `${error.name} ${code}`;
  return error.constructor === Error ? error.message : error.name;
}
export type CoverageManifest = z.infer<typeof coverageManifest>;
type CoverageRecord = z.infer<typeof coverageRecord>;

function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
export function coverageDigest(records: CoverageRecord[]): string {
  const canonical = records
    .map((record) => ({
      identity: record.identity,
      fact: Object.fromEntries(
        Object.entries(record.fact).sort(([a], [b]) => compareCodeUnits(a, b)),
      ),
    }))
    .sort((a, b) => compareCodeUnits(a.identity, b.identity));
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
export function compareCoverageRecords(
  expected: CoverageRecord[],
  actual: CoverageRecord[],
): boolean {
  return (
    new Set(expected.map((r) => r.identity)).size === expected.length &&
    new Set(actual.map((r) => r.identity)).size === actual.length &&
    expected.length === actual.length &&
    coverageDigest(expected) === coverageDigest(actual)
  );
}

const SOURCE_LOCKS = `LOCK TABLE delegator_stake_change_events,delegator_stake_epoch_members,
  delegator_stake_epochs,drep_site_event,drep_timeline_event,dreps,proposal_votes,proposals,timeline_event_gap IN SHARE MODE`;

/** This is an operator boundary for reviewed authoritative exports, not a provider/backfill worker. */
export async function reconcileTimelineCoverage(
  db: DataSource,
  raw: unknown,
  network: string,
) {
  const m = coverageManifest.parse(raw);
  if (m.network !== network) throw new Error('Coverage network mismatch');
  if (
    Date.parse(m.successfulAt) > Date.now() ||
    Date.parse(m.through.time) > Date.parse(m.successfulAt)
  )
    throw new Error('Future coverage time');
  return db.transaction('REPEATABLE READ', async (manager) => {
    await manager.query(
      "SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'",
    );
    await manager.query(SOURCE_LOCKS);
    const aliases = await resolveTimelineAliases(manager, m.drepId);
    const revoke = async (reason: string) =>
      manager.query<void>(
        `UPDATE timeline_source_coverage SET state='revoked',revoked_at=clock_timestamp(),last_failure=$4
       WHERE network=$1 AND drep_id=ANY($2::text[]) AND source=$3`,
        [network, aliases, m.source, reason],
      );
    // #445 cannot yet supply ledger certificate positions; notes need privacy-safe archival proof.
    if (!['votes', 'profile_claim', 'stake_changes'].includes(m.source)) {
      await revoke('source_contract_unavailable');
      return {
        state: 'blocked' as const,
        reason: 'source_contract_unavailable' as const,
      };
    }
    const [gaps] = await manager.query<{ unresolved: boolean }[]>(
      `SELECT EXISTS(SELECT 1 FROM timeline_event_gap g JOIN drep_timeline_event e ON e.id=g.event_id
       WHERE e.drep_id=ANY($1::text[])) AS unresolved`,
      [aliases],
    );
    const actual = gaps.unresolved
      ? null
      : await readCoverageRecords(manager, m, aliases);
    if (!actual || !compareCoverageRecords(m.records, actual)) {
      await revoke('reconciliation_failed');
      return {
        state: 'revoked' as const,
        reason: 'reconciliation_failed' as const,
      };
    }
    // An older receipt must not resurrect evidence after rollback or overwrite a
    // newer success, including one recorded under a legacy/canonical alias.
    const previous = await manager.query<
      {
        successful_at: Date;
        through_slot: string;
        from_slot: string;
        through_epoch: number;
        from_epoch: number;
      }[]
    >(
      `SELECT successful_at,through_slot,from_slot,through_epoch,from_epoch FROM timeline_source_coverage
       WHERE network=$1 AND drep_id=ANY($2::text[]) AND source=$3 FOR UPDATE`,
      [network, aliases, m.source],
    );
    if (
      previous.some(
        (row) =>
          row.successful_at.getTime() > Date.parse(m.successfulAt) ||
          BigInt(row.through_slot) > BigInt(m.through.slot) ||
          row.through_epoch > m.through.epoch ||
          row.from_epoch < m.from.epoch ||
          BigInt(row.from_slot) < BigInt(m.from.slot),
      )
    ) {
      await revoke('receipt_regression');
      return {
        state: 'revoked' as const,
        reason: 'receipt_regression' as const,
      };
    }
    // Readers aggregate every alias, so a target keeps exactly one receipt per source.
    await manager.query(
      `DELETE FROM timeline_source_coverage WHERE network=$1 AND drep_id=ANY($2::text[]) AND drep_id<>$3 AND source=$4`,
      [network, aliases, m.drepId, m.source],
    );
    await manager.query(
      `INSERT INTO timeline_source_coverage
      (network,drep_id,source,state,from_epoch,from_slot,from_hash,through_epoch,through_slot,through_hash,
       range_basis,backfill_state,source_revision,source_sha256,approval_ref,identities_sha256,verified_count,successful_at,from_time,through_time)
      VALUES($1,$2,$3,'verified',$4,$5,$6,$7,$8,$9,$10,'complete',$11,$12,$13,$14,$15,$16,$17,$18)
      ON CONFLICT(network,drep_id,source) DO UPDATE SET state='verified',from_epoch=EXCLUDED.from_epoch,
      from_slot=EXCLUDED.from_slot,from_hash=EXCLUDED.from_hash,through_epoch=EXCLUDED.through_epoch,
      through_slot=EXCLUDED.through_slot,through_hash=EXCLUDED.through_hash,range_basis=EXCLUDED.range_basis,
      source_revision=EXCLUDED.source_revision,source_sha256=EXCLUDED.source_sha256,approval_ref=EXCLUDED.approval_ref,
      identities_sha256=EXCLUDED.identities_sha256,verified_count=EXCLUDED.verified_count,
      successful_at=EXCLUDED.successful_at,from_time=EXCLUDED.from_time,through_time=EXCLUDED.through_time,
      reconciled_at=clock_timestamp(),run_id=gen_random_uuid(),revoked_at=NULL,last_failure=NULL`,
      [
        network,
        m.drepId,
        m.source,
        m.from.epoch,
        m.from.slot,
        m.from.hash,
        m.through.epoch,
        m.through.slot,
        m.through.hash,
        m.rangeBasis,
        m.sourceRevision,
        m.sourceSha256,
        m.approvalRef,
        coverageDigest(actual),
        actual.length,
        m.successfulAt,
        m.from.time,
        m.through.time,
      ],
    );
    return {
      state: 'verified' as const,
      source: m.source,
      digest: coverageDigest(actual),
      count: actual.length,
    };
  });
}

/** Exported facts carry UTC timestamps with exactly six fractional digits. */
const utcMicros = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

async function readCoverageRecords(
  manager: EntityManager,
  m: CoverageManifest,
  aliases: string[],
): Promise<CoverageRecord[] | null> {
  if (m.source === 'profile_claim')
    return manager.query<CoverageRecord[]>(
      `SELECT event_key AS identity,jsonb_build_object(
      'profileId',profile_id,'drepId',drep_id,'occurredAt',${utcMicros('occurred_at')},
      'source',source,'evidenceRef',evidence_ref,'actorSignatureId',actor_signature_id,
      'actorStakeKey',actor_stake_key,'controllerId',controller_id) AS fact FROM drep_site_event
      WHERE drep_id=ANY($1::text[]) AND occurred_at BETWEEN $2::timestamptz AND $3::timestamptz LIMIT 100001`,
      [aliases, m.from.time, m.through.time],
    );
  if (m.source === 'votes') {
    const [bad] = await manager.query<{ invalid: boolean }[]>(
      `SELECT EXISTS(SELECT 1 FROM proposal_votes v WHERE voter=ANY($1::text[])
      AND lower(voter_role)='drep' AND (block_time IS NULL OR vote_epoch IS NULL OR block_slot IS NULL OR tx_hash IS NULL OR tx_index IS NULL
        OR tx_hash !~ '^[a-f0-9]{64}$' OR block_slot<0 OR tx_index<0 OR vote_epoch<0 OR vote IS NULL OR lower(vote) NOT IN ('yes','no','abstain')
        OR NOT EXISTS(SELECT 1 FROM proposals p WHERE p.id=v.proposal_id AND p.tx_hash ~ '^[a-f0-9]{64}$'))) AS invalid`,
      [aliases],
    );
    if (bad.invalid) return null;
    return manager.query<CoverageRecord[]>(
      `SELECT tx_hash||':'||proposal_id||':'||tx_index::text AS identity,
      jsonb_build_object('proposalId',proposal_id,'vote',lower(vote),'epoch',vote_epoch,'slot',block_slot::text,
      'txIndex',tx_index,'occurredAt',${utcMicros('block_time')}) AS fact
      FROM proposal_votes WHERE voter=ANY($1::text[]) AND lower(voter_role)='drep'
      AND block_slot BETWEEN $2::bigint AND $3::bigint LIMIT 100001`,
      [aliases, m.from.slot, m.through.slot],
    );
  }
  const [bad] = await manager.query<{ invalid: boolean }[]>(
    `SELECT EXISTS(
    SELECT 1 FROM generate_series($3::integer-1,$4::integer) e(epoch)
    WHERE NOT EXISTS(SELECT 1 FROM delegator_stake_epochs c WHERE c.network=$1 AND c.drep_id=ANY($2::text[])
      AND c.epoch_no=e.epoch AND c.complete
      AND (c.epoch_no=$3::integer-1 OR EXISTS(SELECT 1 FROM delegator_stake_epochs p
        WHERE p.network=c.network AND p.drep_id=c.drep_id AND p.epoch_no=c.epoch_no-1 AND p.complete
        AND p.boundary_slot<c.boundary_slot AND p.boundary_time<c.boundary_time))
      AND c.expected_members=(SELECT count(*) FROM delegator_stake_epoch_members x
        WHERE x.network=c.network AND x.drep_id=c.drep_id AND x.epoch_no=c.epoch_no)
      AND c.expected_total_lovelace=COALESCE((SELECT sum(amount_lovelace) FROM delegator_stake_epoch_members x
        WHERE x.network=c.network AND x.drep_id=c.drep_id AND x.epoch_no=c.epoch_no),0))) AS invalid`,
    [m.network, aliases, m.from.epoch, m.through.epoch],
  );
  if (bad.invalid) return null;
  return manager.query<CoverageRecord[]>(
    `SELECT 'boundary:'||epoch_no::text AS identity,jsonb_build_object(
      'slot',boundary_slot::text,'hash',block_hash,'digest',digest,'revision',source_revision,
      'members',expected_members,'total',expected_total_lovelace::text) AS fact
    FROM delegator_stake_epochs WHERE network=$1 AND drep_id=ANY($2::text[]) AND epoch_no BETWEEN $3::integer-1 AND $4::integer
    UNION ALL SELECT 'member:'||epoch_no||':'||stake_address,jsonb_build_object('amount',amount_lovelace::text,'continuous',continuous)
      FROM delegator_stake_epoch_members WHERE network=$1 AND drep_id=ANY($2::text[]) AND epoch_no BETWEEN $3::integer-1 AND $4::integer
    UNION ALL SELECT 'change:'||epoch_no||':'||stake_address,jsonb_build_object('delta',delta_lovelace::text,'after',stake_after_lovelace::text)
      FROM delegator_stake_change_events WHERE network=$1 AND drep_id=ANY($2::text[]) AND epoch_no BETWEEN $3 AND $4 LIMIT 100001`,
    [m.network, aliases, m.from.epoch, m.through.epoch],
  );
}
