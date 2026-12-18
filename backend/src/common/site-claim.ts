import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import type { DataSource, EntityManager } from 'typeorm';

export interface SiteClaimInput {
  voter_id?: string;
  drep_bech32?: string;
  stake_addr?: string;
  signatures: { signature: string; key: string; type?: string }[];
}
export interface SiteClaimResult {
  profileId: number;
  signature: { id: number; drep_bech32: string; stakeKey: string };
  created: boolean;
}

/** Serializes claim writers and historical recovery on one transaction lock. */
export const SITE_EVENT_LOCK_SQL = 'SELECT pg_advisory_xact_lock(446, 1)';

/** A claim that can never succeed on retry: incomplete proof or another owner. */
export class SiteClaimRejectedError extends Error {}

export function drepAliases(id: string): string[] {
  try {
    const drep = DRep.from_bech32(id);
    return [...new Set([id, drep.to_bech32(false), drep.to_bech32(true)])];
  } catch {
    return [id];
  }
}

/** Claim forms submit CIP-105; Timeline readers match the gateway's CIP-129 form. */
function chainDrepId(id: string): string {
  try {
    return DRep.from_bech32(id).to_bech32(true);
  } catch {
    return id;
  }
}

/**
 * `authorize` runs under the claim lock before any read or write, so a proof
 * check and its one-time challenge commit or roll back with the claim.
 */
export async function claimSiteProfile(
  db: DataSource,
  input: SiteClaimInput,
  authorize?: (manager: EntityManager) => Promise<void>,
  evidence: 'signature' | 'governance_session' = 'signature',
): Promise<SiteClaimResult> {
  if (
    !input.voter_id ||
    !input.drep_bech32 ||
    !input.stake_addr ||
    (evidence === 'signature' && !input.signatures?.length) ||
    (evidence === 'governance_session' &&
      (!authorize || input.signatures?.length !== 0)) ||
    input.signatures?.some((s) => !s.key || !s.signature)
  )
    throw new SiteClaimRejectedError('A complete claim proof is required');

  const profileAliases = drepAliases(input.drep_bech32);
  const controllerAliases = drepAliases(input.voter_id);
  return db.transaction(async (manager) => {
    await manager.query(SITE_EVENT_LOCK_SQL);
    await authorize?.(manager);
    const linked = await manager.query<
      {
        id: number;
        profileId: number;
        drep_bech32: string;
        stakeKey: string;
        voterId: string;
      }[]
    >(
      `SELECT s.id,s."drepId" AS "profileId",s.drep_bech32,s."stakeKey",s."voterId"
       FROM signature s JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
       WHERE s.drep_bech32=ANY($1::text[])
       ORDER BY s.id FOR UPDATE OF s`,
      [profileAliases],
    );
    if (linked.length) {
      const existing = linked.find(
        (s) =>
          s.stakeKey === input.stake_addr &&
          controllerAliases.includes(s.voterId),
      );
      if (!existing || linked.some((s) => s.profileId !== existing.profileId))
        throw new SiteClaimRejectedError(
          'Claim conflicts with an existing profile',
        );
      return {
        profileId: existing.profileId,
        signature: existing,
        created: false,
      };
    }

    const [profile] = await manager.query<{ id: number }[]>(
      'INSERT INTO drep DEFAULT VALUES RETURNING id',
    );
    let actor: SiteClaimResult['signature'];
    if (evidence === 'governance_session') {
      [actor] = await manager.query<SiteClaimResult['signature'][]>(
        `INSERT INTO signature ("drepId","voterId",drep_bech32,"stakeKey",type,"lastSignedIn") VALUES ($1,$2,$3,$4,'drep_session',clock_timestamp()) RETURNING id,drep_bech32,"stakeKey"`,
        [profile.id, input.voter_id, input.drep_bech32, input.stake_addr],
      );
    }
    for (const proof of input.signatures) {
      const [existing] = await manager.query<
        { id: number; drepId: number | null }[]
      >(
        `SELECT id,"drepId" FROM signature WHERE "stakeKey"=$1 AND "signatureKey"=$2 AND "drepId" IS NULL ORDER BY id LIMIT 1 FOR UPDATE`,
        [input.stake_addr, proof.key],
      );
      const parameters = [
        profile.id,
        input.voter_id,
        input.drep_bech32,
        input.stake_addr,
        proof.key,
        proof.signature,
        proof.type ?? 'drep',
      ];
      const [signature] = await manager.query<SiteClaimResult['signature'][]>(
        existing
          ? `UPDATE signature SET "drepId"=$1,"voterId"=$2,drep_bech32=$3,"stakeKey"=$4,"signatureKey"=$5,signature=$6,type=$7 WHERE id=$8 RETURNING id,drep_bech32,"stakeKey"`
          : `INSERT INTO signature ("drepId","voterId",drep_bech32,"stakeKey","signatureKey",signature,type,"lastSignedIn") VALUES ($1,$2,$3,$4,$5,$6,$7,clock_timestamp()) RETURNING id,drep_bech32,"stakeKey"`,
        existing ? [...parameters, existing.id] : parameters,
      );
      actor ??= signature;
    }
    await manager.query(
      `INSERT INTO drep_site_event (event_key,event_type,profile_id,drep_id,actor_signature_id,actor_stake_key,controller_id,occurred_at,source,evidence_ref)
       VALUES ($1,'profile_claim',$2,$3,$4,$5,$6,clock_timestamp(),'claim_writer',$1)`,
      [
        `profile-claim:${profile.id}`,
        profile.id,
        chainDrepId(input.drep_bech32),
        actor.id,
        input.stake_addr,
        input.voter_id,
      ],
    );
    return { profileId: profile.id, signature: actor, created: true };
  });
}
