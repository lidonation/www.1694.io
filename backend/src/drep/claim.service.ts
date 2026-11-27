import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { Drep } from 'src/entities/drep.entity';
import { Signature } from 'src/entities/signatures.entity';
import { createDrepDto } from 'src/dto';
import { ClaimChallenge, ClaimProof } from './claim.contract';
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
      expiresAt: rows[0].expires_at.toISOString(),
    };
  }

  private async validate(
    manager: EntityManager,
    stakeKey: string,
    drepId: string,
    proof: ClaimProof,
  ) {
    if (!stakeKey) throw new UnauthorizedException();
    if (
      !proof ||
      typeof proof.challengeId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        proof.challengeId,
      )
    ) {
      throw new BadRequestException('A fresh claim proof is required');
    }
    const canonical = canonicalClaimDrep(drepId);
    const rows: { nonce: string }[] = await manager.query(
      `SELECT nonce FROM claim_challenge
      WHERE id = $1 AND stake_key = $2 AND drep_id = $3 AND expires_at > clock_timestamp() FOR UPDATE`,
      [proof.challengeId, stakeKey, canonical],
    );
    if (rows.length !== 1)
      throw new BadRequestException(
        'The claim challenge has expired or is unavailable',
      );
    await checkClaimProof(proof, canonical, rows[0].nonce);
    return canonical;
  }

  async verify(stakeKey: string, drepId: string, proof: ClaimProof) {
    await this.dataSource.transaction((manager) =>
      this.validate(manager, stakeKey, drepId, proof),
    );
    return { publicKeyMatch: true };
  }

  async save(stakeKey: string, dto: createDrepDto) {
    if (dto.stake_addr && dto.stake_addr !== stakeKey)
      throw new BadRequestException('Claimant does not match the session');
    return this.dataSource.transaction(async (manager) => {
      const canonical = await this.validate(
        manager,
        stakeKey,
        dto.drep_bech32,
        dto.claimProof,
      );
      // A single profile may have multiple proved keys; never accept an unproved extra signature.
      const proof = dto.claimProof;
      const voterId = dto.voter_id
        ? canonicalClaimDrep(dto.voter_id)
        : canonical;
      const insertedDrep = await manager.getRepository(Drep).insert({});
      await manager.getRepository(Signature).insert({
        drep: { id: insertedDrep.identifiers[0].id },
        stakeKey,
        voterId,
        drep_bech32: canonical,
        signatureKey: proof.key,
        signature: proof.signature,
        type: 'drep',
      });
      const consumed = await manager.query<{ id: string }[]>(
        'WITH consumed AS (DELETE FROM claim_challenge WHERE id = $1 AND expires_at > clock_timestamp() RETURNING id) SELECT id FROM consumed',
        [proof.challengeId],
      );
      if (consumed.length !== 1)
        throw new BadRequestException('The claim challenge has expired');
      return { insertedDrep };
    });
  }
}
