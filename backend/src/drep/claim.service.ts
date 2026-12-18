import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import {
  claimSiteProfile,
  drepAliases,
  SiteClaimRejectedError,
  type SiteClaimResult,
} from 'src/common/site-claim';
import type {
  ClaimChallenge,
  ClaimDrepInput,
  ClaimProof,
} from './claim.contract';
import {
  canonicalClaimDrep,
  checkClaimProof,
  claimAuxiliaryData,
} from './claim-proof';

@Injectable()
export class ClaimService {
  constructor(
    @InjectDataSource('default') private readonly dataSource: DataSource,
  ) {}

  async issue(stakeKey: string, drepId: string): Promise<ClaimChallenge> {
    if (!stakeKey) throw new UnauthorizedException();
    const canonical = canonicalClaimDrep(drepId);
    const challengeId = randomUUID();
    const nonce = randomBytes(32).toString('hex');
    const rows: { expires_at: Date }[] = await this.dataSource.transaction(
      async (manager) => {
        const [otherOwner] = await manager.query<{ exists: boolean }[]>(
          `SELECT EXISTS (SELECT 1 FROM signature s JOIN drep d ON d.id=s."drepId"
            WHERE d."deletedAt" IS NULL AND s.drep_bech32=ANY($1::text[])
            AND s."stakeKey" IS DISTINCT FROM $2) AS exists`,
          [drepAliases(canonical), stakeKey],
        );
        if (otherOwner.exists)
          throw new ConflictException('This DRep profile is already claimed');
        // Bounded, non-blocking sweep: concurrent issuers skip rows another transaction is deleting.
        await manager.query(
          `DELETE FROM claim_challenge WHERE id IN (
            SELECT id FROM claim_challenge WHERE expires_at <= CURRENT_TIMESTAMP
            LIMIT 100 FOR UPDATE SKIP LOCKED)`,
        );
        // Serialize issuance per claimant to keep abandoned challenges bounded across replicas.
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          stakeKey,
        ]);
        await manager.query(
          'DELETE FROM claim_challenge WHERE stake_key = $1',
          [stakeKey],
        );
        return manager.query(
          `INSERT INTO claim_challenge (id, stake_key, drep_id, nonce, expires_at)
          VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP + interval '5 minutes') RETURNING expires_at`,
          [challengeId, stakeKey, canonical, nonce],
        );
      },
    );
    return {
      challengeId,
      drepId: canonical,
      message: `1694.io claim:${nonce}`,
      auxiliaryData: claimAuxiliaryData(nonce).to_hex(),
      expiresAt: new Date(rows[0].expires_at).toISOString(),
    };
  }

  private async validate(
    manager: EntityManager,
    stakeKey: string,
    drepId: string,
    proof: ClaimProof,
  ) {
    if (!stakeKey) throw new UnauthorizedException();
    if (!proof?.challengeId)
      throw new BadRequestException('A fresh claim proof is required');
    const rows: { nonce: string }[] = await manager.query(
      `SELECT nonce FROM claim_challenge
      WHERE id = $1 AND stake_key = $2 AND drep_id = $3 AND expires_at > clock_timestamp() FOR UPDATE`,
      [proof.challengeId, stakeKey, drepId],
    );
    if (rows.length !== 1)
      throw new BadRequestException(
        'The claim challenge has expired or is unavailable',
      );
    await checkClaimProof(proof, drepId, rows[0].nonce);
  }

  async verify(stakeKey: string, drepId: string, proof: ClaimProof) {
    const canonical = canonicalClaimDrep(drepId);
    await this.dataSource.transaction((manager) =>
      this.validate(manager, stakeKey, canonical, proof),
    );
    return { publicKeyMatch: true };
  }

  async sessionClaimStatus(credential: string) {
    const drepId = canonicalClaimDrep(credential);
    const [row] = await this.dataSource.query<{ claimed: boolean }[]>(
      `SELECT EXISTS (SELECT 1 FROM signature s JOIN drep d ON d.id=s."drepId"
        WHERE d."deletedAt" IS NULL AND s.drep_bech32=ANY($1::text[])) AS claimed`,
      [drepAliases(drepId)],
    );
    return { drepId, claimed: row.claimed };
  }

  async linkedAccount(identity: {
    role: 'drep' | 'stakeholder';
    credential: string;
  }) {
    const byDrep = identity.role === 'drep';
    const rows = await this.dataSource.query<
      { id: number; drepId: string; stakeKey: string }[]
    >(
      `SELECT s.id, s.drep_bech32 AS "drepId", s."stakeKey"
        FROM signature s JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
        WHERE s.type='drep_session' AND ${byDrep ? 's.drep_bech32' : 's."stakeKey"'}=$1 LIMIT 2`,
      [byDrep ? canonicalClaimDrep(identity.credential) : identity.credential],
    );
    return rows.length === 1 ? rows[0] : null;
  }

  async claimWithSession(
    stakeKey: string,
    drepId: string,
    verifiedCredential: string,
  ) {
    if (!stakeKey) throw new UnauthorizedException();
    const canonical = canonicalClaimDrep(drepId);
    if (canonicalClaimDrep(verifiedCredential) !== canonical)
      throw new ForbiddenException(
        'The signed-in DRep does not match this profile',
      );
    try {
      return await claimSiteProfile(
        this.dataSource,
        {
          voter_id: canonical,
          drep_bech32: canonical,
          stake_addr: stakeKey,
          signatures: [],
        },
        async (manager) => {
          const [linked] = await manager.query<{ drepId: string }[]>(
            `SELECT s.drep_bech32 AS "drepId"
             FROM signature s JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
             WHERE s.type='drep_session' AND s."stakeKey"=$1`,
            [stakeKey],
          );
          if (linked && linked.drepId !== canonical)
            throw new ConflictException(
              'This stake account is already linked to a different DRep',
            );
          const [existing] = await manager.query<
            { type: string; stakeKey: string }[]
          >(
            `SELECT s.type, s."stakeKey" FROM signature s JOIN drep d ON d.id=s."drepId"
             WHERE d."deletedAt" IS NULL AND s.drep_bech32=ANY($1::text[]) LIMIT 1`,
            [drepAliases(canonical)],
          );
          if (
            existing &&
            (existing.type !== 'drep_session' || existing.stakeKey !== stakeKey)
          )
            throw new ConflictException('This DRep profile is already claimed');
        },
        'governance_session',
      );
    } catch (error) {
      if (error instanceof SiteClaimRejectedError)
        throw new ConflictException(error.message);
      throw error;
    }
  }

  /** Claims a profile for the session; the proof is the only signature stored. */
  async claim(
    stakeKey: string,
    input: ClaimDrepInput,
  ): Promise<SiteClaimResult> {
    if (!stakeKey) throw new UnauthorizedException();
    if (input.stake_addr && input.stake_addr !== stakeKey)
      throw new BadRequestException('Claimant does not match the session');
    const drep = canonicalClaimDrep(input.drep_bech32);
    const proof = input.claimProof;
    try {
      return await claimSiteProfile(
        this.dataSource,
        {
          voter_id: drep,
          drep_bech32: drep,
          stake_addr: stakeKey,
          signatures: [
            { key: proof.key, signature: proof.signature, type: 'drep' },
          ],
        },
        async (manager) => {
          await this.validate(manager, stakeKey, drep, proof);
          await manager.query('DELETE FROM claim_challenge WHERE id = $1', [
            proof.challengeId,
          ]);
        },
      );
    } catch (error) {
      if (error instanceof SiteClaimRejectedError)
        throw new ConflictException(error.message);
      throw error;
    }
  }
}
