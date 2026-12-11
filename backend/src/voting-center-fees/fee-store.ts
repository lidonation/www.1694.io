import { Injectable } from '@nestjs/common';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { DataSource } from 'typeorm';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import {
  feeError,
  RESERVING_FEE_INPUTS,
  SPONSORED_LIMIT,
} from './fees.contract';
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
  offline_signer: string | null;
  offline_witness: string | null;
}
export type HeldRow = FeeRow & { tx_hash: string };

const COLUMNS = `mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, state, platform_key, offline_signer, offline_witness`;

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
      WHERE ${RESERVING_FEE_INPUTS} AND expires_slot > $1 AND fee_inputs && $2::text[]
      UNION ALL SELECT fee_inputs FROM voting_center_survey_batch WHERE expires_slot >= $1 AND fee_inputs && $2::text[]
    `,
      [slot, inputs],
    );
    return new Set(rows.flatMap((row) => row.fee_inputs));
  }

  async save(
    identity: GovernanceIdentity,
    draft: FeeDraft & {
      walletSigners: string[];
      feeInputs: string[];
      offlineSigner?: string;
    },
    slot: number,
    ttl: number,
    platformKey?: string,
  ) {
    await this.db.query(
      `DELETE FROM voting_center_fee_transaction WHERE state = 'draft' AND expires_slot <= $1`,
      [slot],
    );
    const insert = (manager: Pick<DataSource, 'query'>) =>
      manager.query(
        `
      INSERT INTO voting_center_fee_transaction
        (tx_hash, role, credential, mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, platform_key, offline_signer)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (tx_hash) DO NOTHING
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
          draft.offlineSigner ?? null,
        ],
      );
    if (!draft.offlineSigner || draft.mode !== 'sponsored') {
      await insert(this.db);
      return;
    }
    // A held draft reserves its platform inputs for days, so it may not share one.
    await this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(1694, 575)`);
      const conflicts: unknown[] = await manager.query(
        `
        SELECT 1 FROM voting_center_fee_transaction
        WHERE ${RESERVING_FEE_INPUTS} AND tx_hash <> $3 AND expires_slot > $1 AND fee_inputs && $2::text[]
        UNION ALL SELECT 1 FROM voting_center_survey_batch WHERE expires_slot >= $1 AND fee_inputs && $2::text[] LIMIT 1
      `,
        [slot, draft.feeInputs, draft.txHash],
      );
      if (conflicts.length) return feeError('sponsorship_unavailable', 409);
      await insert(manager);
    });
  }

  async find(identity: GovernanceIdentity, hash: string): Promise<FeeRow> {
    const [row]: FeeRow[] = await this.db.query(
      `
      SELECT ${COLUMNS} FROM voting_center_fee_transaction
      WHERE tx_hash = $1 AND role = $2 AND credential = $3
    `,
      [hash, identity.role, identity.credential],
    );
    if (!row) return feeError('fee_transaction_not_found', 404);
    return row;
  }

  /** Kept pool or committee transactions still valid or already sent, newest first, bounded. */
  async held(identity: GovernanceIdentity, slot: number): Promise<HeldRow[]> {
    return this.db.query(
      `
      SELECT tx_hash, ${COLUMNS} FROM voting_center_fee_transaction
      WHERE role = $1 AND credential = $2 AND offline_signer IS NOT NULL
        AND (state <> 'draft' OR expires_slot > $3)
      ORDER BY expires_slot DESC, tx_hash
      LIMIT 50
    `,
      [identity.role, identity.credential, slot],
    );
  }

  /** A new plan replaces this credential's unsent pool or committee transactions and frees their inputs. */
  async discardHeld(identity: GovernanceIdentity) {
    await this.db.query(
      `
      DELETE FROM voting_center_fee_transaction
      WHERE role = $1 AND credential = $2 AND state = 'draft' AND offline_signer IS NOT NULL
    `,
      [identity.role, identity.credential],
    );
  }

  /** Keeps a verified offline witness; false when the draft is gone, already sent or already signed. */
  async keepWitness(
    identity: GovernanceIdentity,
    hash: string,
    witness: string,
  ): Promise<boolean> {
    const [{ count }]: { count: number }[] = await this.db.query(
      `
      WITH kept AS (
        UPDATE voting_center_fee_transaction SET offline_witness = $4
        WHERE tx_hash = $1 AND role = $2 AND credential = $3 AND state = 'draft'
          AND offline_signer IS NOT NULL AND offline_witness IS NULL
        RETURNING 1
      ) SELECT count(*)::int AS count FROM kept
    `,
      [hash, identity.role, identity.credential, witness],
    );
    return count === 1;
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
          WHERE ${RESERVING_FEE_INPUTS} AND tx_hash <> $3 AND expires_slot > $1 AND fee_inputs && $2::text[]
          UNION ALL SELECT 1 FROM voting_center_survey_batch WHERE expires_slot >= $1 AND fee_inputs && $2::text[] LIMIT 1
        `,
          [slot, row.fee_inputs, hash],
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
