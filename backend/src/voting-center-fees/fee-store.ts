import { Injectable } from '@nestjs/common';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { DataSource } from 'typeorm';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { feeError, SPONSORED_LIMIT } from './fees.contract';
import type { FeeDraft } from './fees.contract';

type State = 'draft' | 'pending' | 'submitted' | 'confirmed' | 'rejected';
export interface FeeRow {
  mode: FeeDraft['mode'];
  unsigned_tx: string;
  expires_slot: string;
  wallet_signers: string[];
  fee_inputs: string[];
  state: State;
  platform_key: string | null;
}

@Injectable()
export class FeeStore {
  constructor(
    private readonly db: DataSource,
    private readonly notices: VotingCenterNotices,
  ) {}

  async quota(identity: GovernanceIdentity): Promise<number> {
    const [row]: [{ count: number }] = await this.db.query(
      `
      SELECT count(*)::int AS count FROM voting_center_fee_transaction
      WHERE role = $1 AND credential = $2 AND mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed')
    `,
      [identity.role, identity.credential],
    );
    return row.count;
  }

  async reserved(inputs: string[], slot: number): Promise<Set<string>> {
    const rows: { fee_inputs: string[] }[] = await this.db.query(
      `
      SELECT fee_inputs FROM voting_center_fee_transaction
      WHERE mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed') AND expires_slot > $1 AND fee_inputs && $2::text[]
      UNION ALL SELECT fee_inputs FROM voting_center_survey_batch WHERE expires_slot >= $1 AND fee_inputs && $2::text[]
    `,
      [slot, inputs],
    );
    return new Set(rows.flatMap((row) => row.fee_inputs));
  }

  async save(
    identity: GovernanceIdentity,
    draft: FeeDraft & { walletSigners: string[]; feeInputs: string[] },
    slot: number,
    ttl: number,
    platformKey?: string,
  ) {
    await this.db.query(
      `DELETE FROM voting_center_fee_transaction WHERE state = 'draft' AND expires_slot <= $1`,
      [slot],
    );
    await this.db.query(
      `
      INSERT INTO voting_center_fee_transaction
        (tx_hash, role, credential, mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, platform_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (tx_hash) DO NOTHING
    `,
      [
        draft.txHash,
        identity.role,
        identity.credential,
        draft.mode,
        draft.unsignedTx,
        ttl,
        draft.walletSigners,
        draft.feeInputs,
        platformKey ?? null,
      ],
    );
  }

  async find(identity: GovernanceIdentity, hash: string): Promise<FeeRow> {
    const [row]: FeeRow[] = await this.db.query(
      `
      SELECT mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, state, platform_key FROM voting_center_fee_transaction
      WHERE tx_hash = $1 AND role = $2 AND credential = $3
    `,
      [hash, identity.role, identity.credential],
    );
    if (!row) return feeError('fee_transaction_not_found', 404);
    return row;
  }

  async beginSubmission(
    identity: GovernanceIdentity,
    hash: string,
    slot: number,
  ): Promise<'started' | Exclude<State, 'draft'>> {
    return this.db.transaction(async (manager) => {
      // A transaction-scoped lock protects quota and shared platform inputs across replicas.
      await manager.query(`SELECT pg_advisory_xact_lock(1694, 575)`);
      const [row]: FeeRow[] = await manager.query(
        `
        SELECT mode, expires_slot, fee_inputs, state FROM voting_center_fee_transaction
        WHERE tx_hash = $1 AND role = $2 AND credential = $3 FOR UPDATE
      `,
        [hash, identity.role, identity.credential],
      );
      if (!row) return feeError('fee_transaction_not_found', 404);
      if (row.state !== 'draft') return row.state;
      if (Number(row.expires_slot) <= slot)
        return feeError('fee_transaction_expired', 409);
      if (row.mode === 'sponsored') {
        const [quota]: [{ count: number }] = await manager.query(
          `
          SELECT count(*)::int AS count FROM voting_center_fee_transaction
          WHERE role = $1 AND credential = $2 AND mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed')
        `,
          [identity.role, identity.credential],
        );
        if (quota.count >= SPONSORED_LIMIT)
          return feeError('sponsorship_limit_reached', 409);
        const conflicts: unknown[] = await manager.query(
          `
          SELECT 1 FROM voting_center_fee_transaction
          WHERE mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed') AND expires_slot > $1 AND fee_inputs && $2::text[]
          UNION ALL SELECT 1 FROM voting_center_survey_batch WHERE expires_slot >= $1 AND fee_inputs && $2::text[] LIMIT 1
        `,
          [slot, row.fee_inputs],
        );
        if (conflicts.length) return feeError('sponsorship_unavailable', 409);
      }
      await manager.query(
        `UPDATE voting_center_fee_transaction SET state = 'pending' WHERE tx_hash = $1`,
        [hash],
      );
      return 'started';
    });
  }

  /** The provider refused before accepting the transaction, so it may be retried. */
  async release(hash: string) {
    await this.db.query(
      `UPDATE voting_center_fee_transaction SET state = 'draft' WHERE tx_hash = $1 AND state = 'pending'`,
      [hash],
    );
  }

  async advance(hash: string, state: 'submitted' | 'rejected') {
    await this.db.query(
      `UPDATE voting_center_fee_transaction SET state = $2 WHERE tx_hash = $1 AND state = 'pending'`,
      [hash, state],
    );
  }

  async expire(hash: string) {
    const [{ expired }] = await this.db.query<{ expired: boolean }[]>(
      `WITH updated AS (
        UPDATE voting_center_fee_transaction SET state = 'rejected'
        WHERE tx_hash = $1 AND state IN ('pending', 'submitted') RETURNING 1
       ) SELECT EXISTS (SELECT 1 FROM updated) AS expired`,
      [hash],
    );
    return expired;
  }

  async confirm(hash: string, chain: { at: Date; feeLovelace?: string }) {
    await this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(1694, 575)`);
      const [confirmed] = await manager.query<
        (GovernanceIdentity & Pick<FeeRow, 'mode'>)[]
      >(
        `WITH confirmed AS (
          UPDATE voting_center_fee_transaction SET state = 'confirmed'
          WHERE tx_hash = $1 AND state IN ('pending', 'submitted') RETURNING role, credential, mode
        ) SELECT role, credential, mode FROM confirmed`,
        [hash],
      );
      if (confirmed?.mode !== 'sponsored') return;
      const [{ count }] = await manager.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM voting_center_fee_transaction
          WHERE role = $1 AND credential = $2 AND mode = 'sponsored' AND state = 'confirmed'`,
        [confirmed.role, confirmed.credential],
      );
      await this.notices.accept(
        { kind: 'SponsoredTxConfirmed', wallet: confirmed, count, ...chain },
        manager,
      );
    });
  }
}
