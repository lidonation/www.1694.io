import { createHash } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { z, ZodError } from 'zod';
import { SITE_EVENT_LOCK_SQL } from './site-claim';

const auditClaim = z.strictObject({
  profileId: z.number().int().positive(),
  drepId: z.string().min(1),
  actorSignatureId: z.number().int().positive(),
  actorStakeKey: z.string().min(1),
  controllerId: z.string().min(1),
  occurredAt: z.iso.datetime({ offset: true }),
  basis: z.literal('completed_claim_audit'),
  outcome: z.literal('committed'),
  evidenceRef: z.string().min(1),
});
export const siteRecoveryManifest = z.strictObject({
  network: z.enum(['mainnet', 'preview']),
  evidenceSet: z.string().min(1),
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  // A human-approved source reference, not a claim that an arbitrary import proves completeness.
  approvalRef: z.string().min(1),
  claims: z.array(auditClaim).max(10000),
});

/** Each evidence set commits atomically. Replay validates every prior fact, not just its key. */
export async function recoverSiteEvents(
  db: DataSource,
  raw: unknown,
  network: string,
) {
  const manifest = siteRecoveryManifest.parse(raw);
  if (manifest.network !== network)
    throw new Error('Recovery network mismatch');
  const hash = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex');
  const keys = manifest.claims.map((c) => `profile-claim:${c.profileId}`);
  if (new Set(keys).size !== keys.length)
    throw new Error('Duplicate claim identity');
  if (manifest.claims.some((c) => Date.parse(c.occurredAt) > Date.now()))
    throw new Error('Future claim time is not supported');
  return db.transaction(async (manager) => {
    await manager.query(SITE_EVENT_LOCK_SQL);
    const [checkpoint] = await manager.query<{ manifest_sha256: string }[]>(
      'SELECT manifest_sha256 FROM site_event_recovery_checkpoint WHERE evidence_set=$1 FOR UPDATE',
      [manifest.evidenceSet],
    );
    if (checkpoint && checkpoint.manifest_sha256 !== hash)
      throw new Error('Evidence set changed; use a new reviewed evidence set');
    for (const claim of manifest.claims) {
      const key = `profile-claim:${claim.profileId}`;
      const [existing] = await manager.query<{ matches: boolean }[]>(
        `SELECT (profile_id=$2 AND drep_id=$3 AND actor_signature_id=$4 AND occurred_at=$5::timestamptz AND actor_stake_key=$6 AND controller_id=$7) AS matches
         FROM drep_site_event WHERE event_key=$1`,
        [
          key,
          claim.profileId,
          claim.drepId,
          claim.actorSignatureId,
          claim.occurredAt,
          claim.actorStakeKey,
          claim.controllerId,
        ],
      );
      if (existing && !existing.matches)
        throw new Error('Conflicting claim evidence');
      if (!existing)
        await manager.query(
          `INSERT INTO drep_site_event (event_key,event_type,profile_id,drep_id,actor_signature_id,occurred_at,source,evidence_ref,actor_stake_key,controller_id)
         VALUES ($1,'profile_claim',$2,$3,$4,$5,'audit_recovery',$6,$7,$8)`,
          [
            key,
            claim.profileId,
            claim.drepId,
            claim.actorSignatureId,
            claim.occurredAt,
            claim.evidenceRef,
            claim.actorStakeKey,
            claim.controllerId,
          ],
        );
    }
    await manager.query(
      `INSERT INTO site_event_recovery_checkpoint (evidence_set,manifest_sha256,last_event_key,processed,network,source_sha256,approval_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (evidence_set) DO UPDATE SET updated_at=clock_timestamp()`,
      [
        manifest.evidenceSet,
        hash,
        keys.at(-1) ?? null,
        keys.length,
        manifest.network,
        manifest.sourceSha256,
        manifest.approvalRef,
      ],
    );
    return {
      network,
      evidenceSet: manifest.evidenceSet,
      manifestSha256: hash,
      processed: keys.length,
      completeness: 'blocked' as const,
    };
  });
}

/**
 * Operator-facing failure reason. Manifest problems name only the failing
 * field paths, never the submitted evidence values.
 */
export function describeRecoveryFailure(error: unknown): string {
  if (error instanceof ZodError)
    return `Invalid manifest at ${error.issues
      .map((issue) => issue.path.join('.') || '(root)')
      .join(', ')}`;
  return error instanceof Error ? error.message : 'Unknown failure';
}
