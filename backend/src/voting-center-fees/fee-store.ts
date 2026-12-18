import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { DataSource } from 'typeorm';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { PlatformInputLocks } from './platform-input-locks';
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
  wallet_witness?: string | null;
  role_batch_id?: string | null;
  role_batch_size?: number | null;
}
export type HeldRow = FeeRow & { tx_hash: string };
type KeptDraft = FeeDraft & {
  walletSigners: string[];
  feeInputs: string[];
  offlineSigner?: string;
};

const COLUMNS = `mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, state, platform_key, offline_signer, offline_witness, wallet_witness, role_batch_id, role_batch_size`;

// Stakeholder sponsorship shares the Voting Center's stake-credential quota.
const quotaRoles = (role: GovernanceIdentity['role']) =>
  role === 'delegator' || role === 'stakeholder'
    ? ['delegator', 'stakeholder']
    : [role];

/** Why a draft is held outside a vote plan. */
export type HeldPurpose = 'drep_update';

@Injectable()
export class FeeStore {
  constructor(
    private readonly db: DataSource,
    private readonly notices: VotingCenterNotices,
    private readonly locks: PlatformInputLocks,
  ) {}

  async quota(identity: GovernanceIdentity): Promise<number> {
    const [row]: [{ count: number }] = await this.db.query(
      `
      SELECT count(*)::int AS count FROM voting_center_fee_transaction
      WHERE role = ANY($1::text[]) AND credential = $2 AND mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed')
    `,
      [quotaRoles(identity.role), identity.credential],
    );
    return row.count;
  }

  /** Inputs held by others; `replacing`'s own held drafts are free, since its new plan replaces them. */
  async reserved(
    inputs: string[],
    slot: number,
    replacing?: GovernanceIdentity,
  ): Promise<Set<string>> {
    const rows: { fee_inputs: string[] }[] = await this.db.query(
      `
      SELECT fee_inputs FROM voting_center_fee_transaction
      WHERE ${RESERVING_FEE_INPUTS} AND expires_slot > $1 AND fee_inputs && $2::text[]
        AND NOT (state = 'draft' AND role IS NOT DISTINCT FROM $3::text AND credential IS NOT DISTINCT FROM $4::text)
    `,
      [slot, inputs, replacing?.role ?? null, replacing?.credential ?? null],
    );
    const busy = this.locks.busy(slot);
    return new Set([
      ...rows.flatMap((row) => row.fee_inputs),
      ...inputs.filter((input) => busy.has(input)),
    ]);
  }

  private heldBySurveys(inputs: readonly string[], slot: number) {
    const busy = this.locks.busy(slot);
    return inputs.some((input) => busy.has(input));
  }

  private dropExpiredDrafts(slot: number) {
    return this.db.query(
      `DELETE FROM voting_center_fee_transaction WHERE state = 'draft' AND expires_slot <= $1`,
      [slot],
    );
  }

  private insert(
    manager: Pick<DataSource, 'query'>,
    identity: GovernanceIdentity,
    draft: KeptDraft,
    ttl: number,
    platformKey?: string,
    batch?: { id: string; size: number },
    purpose?: HeldPurpose,
  ): Promise<{ tx_hash: string }[]> {
    return manager.query<{ tx_hash: string }[]>(
      `
      INSERT INTO voting_center_fee_transaction
        (tx_hash, role, credential, mode, unsigned_tx, expires_slot, wallet_signers, fee_inputs, platform_key, offline_signer, role_batch_id, role_batch_size, held_purpose)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (tx_hash) DO NOTHING
      RETURNING tx_hash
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
        batch?.id ?? null,
        batch?.size ?? null,
        purpose ?? null,
      ],
    );
  }

  async save(
    identity: GovernanceIdentity,
    draft: KeptDraft,
    slot: number,
    ttl: number,
    platformKey?: string,
  ) {
    if (draft.offlineSigner)
      throw new Error('A held draft is kept with replaceHeld');
    await this.dropExpiredDrafts(slot);
    await this.insert(this.db, identity, draft, ttl, platformKey);
  }

  /**
   * Replaces this credential's unsent pool or committee transactions with a new
   * plan in one step, so the earlier plan stays when any new transaction cannot
   * be kept. A sponsored held draft reserves its platform inputs for days, so
   * none of them may be reserved by anything else.
   */
  async replaceHeld(
    identity: GovernanceIdentity,
    drafts: readonly (KeptDraft & { offlineSigner: string; ttl: number })[],
    slot: number,
    platformKey?: string,
    /** False keeps the earlier plan: a survey draft is held beside the votes, not in their place. */
    replace = true,
    /** A purpose-held draft replaces only its own kind, and a vote plan never replaces it. */
    purpose?: HeldPurpose,
  ) {
    await this.dropExpiredDrafts(slot);
    return this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(1694, 575)`);
      if (replace)
        await manager.query(
          `
        DELETE FROM voting_center_fee_transaction
        WHERE role = $1 AND credential = $2 AND state = 'draft' AND offline_signer IS NOT NULL
          AND held_purpose IS NOT DISTINCT FROM $3
      `,
          [identity.role, identity.credential, purpose ?? null],
        );
      const inputs = drafts.flatMap((draft) =>
        draft.mode === 'sponsored' ? draft.feeInputs : [],
      );
      if (inputs.length) {
        const conflicts: unknown[] = await manager.query(
          `
          SELECT 1 FROM voting_center_fee_transaction
          WHERE ${RESERVING_FEE_INPUTS} AND expires_slot > $1 AND fee_inputs && $2::text[] LIMIT 1
        `,
          [slot, inputs],
        );
        if (conflicts.length || this.heldBySurveys(inputs, slot))
          return feeError('sponsorship_unavailable', 409);
      }
      const batchId = randomUUID();
      for (const draft of drafts) {
        const inserted: unknown[] = await this.insert(
          manager,
          identity,
          draft,
          draft.ttl,
          platformKey,
          { id: batchId, size: drafts.length },
          purpose,
        );
        if (inserted.length !== 1)
          return feeError('role_vote_plan_changed', 409);
      }
      return batchId;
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

  async keepWalletWitness(
    identity: GovernanceIdentity,
    hash: string,
    witness: string,
  ) {
    await this.db.query(
      `UPDATE voting_center_fee_transaction SET wallet_witness = $4
        WHERE tx_hash = $1 AND role = $2 AND credential = $3 AND state = 'draft'
          AND role_batch_id IS NOT NULL AND offline_signer IS NOT NULL
          AND cardinality(wallet_signers) > 0 AND wallet_witness IS NULL`,
      [hash, identity.role, identity.credential, witness],
    );
  }

  resumableRoleBatches(
    identity: GovernanceIdentity,
    slot: number,
  ): Promise<{ batchId: string; transactionCount: number }[]> {
    return this.db.query(
      `SELECT role_batch_id AS "batchId", count(*)::int AS "transactionCount"
         FROM voting_center_fee_transaction
        WHERE role = $1 AND credential = $2 AND role_batch_id IS NOT NULL
        GROUP BY role_batch_id
       HAVING count(*) = min(role_batch_size)
          AND bool_and(role_batch_size IS NOT NULL AND mode = 'sponsored' AND offline_signer IS NOT NULL)
          AND min(role_batch_size) = max(role_batch_size)
          AND bool_and(state <> 'rejected' AND (state <> 'draft' OR expires_slot > $3))
          AND bool_or(state IN ('draft', 'pending', 'submitted'))
        ORDER BY max(expires_slot) DESC, role_batch_id
        LIMIT 20`,
      [identity.role, identity.credential, slot],
    );
  }

  async roleBatch(
    identity: GovernanceIdentity,
    batchId: string,
  ): Promise<HeldRow[]> {
    return this.db.query(
      `SELECT tx_hash, ${COLUMNS} FROM voting_center_fee_transaction
        WHERE role = $1 AND credential = $2 AND role_batch_id = $3
        ORDER BY tx_hash`,
      [identity.role, identity.credential, batchId],
    );
  }

  async beginSubmission(
    identity: GovernanceIdentity,
    hash: string,
    slot: number,
    roleBatch?: { id: string; hashes: readonly string[] },
  ): Promise<'started' | Exclude<State, 'draft'>> {
    return this.db.transaction(async (manager) => {
      // A transaction-scoped lock protects quota and shared platform inputs across replicas.
      await manager.query(`SELECT pg_advisory_xact_lock(1694, 575)`);
      const [row]: FeeRow[] = await manager.query(
        `
        SELECT ${COLUMNS} FROM voting_center_fee_transaction
        WHERE tx_hash = $1 AND role = $2 AND credential = $3 FOR UPDATE
      `,
        [hash, identity.role, identity.credential],
      );
      if (!row) return feeError('fee_transaction_not_found', 404);
      if (row.offline_signer) {
        if (!roleBatch || row.role_batch_id !== roleBatch.id)
          return feeError('role_vote_batch_required', 409);
        const members: HeldRow[] = await manager.query(
          `SELECT tx_hash, ${COLUMNS} FROM voting_center_fee_transaction
            WHERE role = $1 AND credential = $2 AND role_batch_id = $3 FOR UPDATE`,
          [identity.role, identity.credential, roleBatch.id],
        );
        if (
          members.length !== row.role_batch_size ||
          members.length !== roleBatch.hashes.length ||
          members.some((member) => !roleBatch.hashes.includes(member.tx_hash))
        )
          return feeError('role_vote_plan_changed', 409);
        if (members.some((member) => !member.offline_witness))
          return feeError('role_signature_required', 409);
        if (
          members.some(
            (member) => member.wallet_signers.length && !member.wallet_witness,
          )
        )
          return feeError('invalid_wallet_witness', 409);
        if (
          members.some(
            (member) =>
              member.state === 'draft' && Number(member.expires_slot) <= slot,
          )
        )
          return feeError('role_vote_expired', 409);
      }
      if (row.state !== 'draft') return row.state;
      if (Number(row.expires_slot) <= slot)
        return feeError('fee_transaction_expired', 409);
      if (row.mode === 'sponsored') {
        const [quota]: [{ count: number }] = await manager.query(
          `
          SELECT count(*)::int AS count FROM voting_center_fee_transaction
          WHERE role = ANY($1::text[]) AND credential = $2 AND mode = 'sponsored' AND state IN ('pending', 'submitted', 'confirmed')
        `,
          [quotaRoles(identity.role), identity.credential],
        );
        if (quota.count >= SPONSORED_LIMIT)
          return feeError('sponsorship_limit_reached', 409);
        const conflicts: unknown[] = await manager.query(
          `
          SELECT 1 FROM voting_center_fee_transaction
          WHERE ${RESERVING_FEE_INPUTS} AND tx_hash <> $3 AND expires_slot > $1 AND fee_inputs && $2::text[] LIMIT 1
        `,
          [slot, row.fee_inputs, hash],
        );
        if (conflicts.length || this.heldBySurveys(row.fee_inputs, slot))
          return feeError('sponsorship_unavailable', 409);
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
          WHERE role = ANY($1::text[]) AND credential = $2 AND mode = 'sponsored' AND state = 'confirmed'`,
        [quotaRoles(confirmed.role), confirmed.credential],
      );
      await this.notices.accept(
        { kind: 'SponsoredTxConfirmed', wallet: confirmed, count, ...chain },
        manager,
      );
    });
  }
}
