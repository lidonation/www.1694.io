import type { DataSource } from 'typeorm';
import { BATCH_TTL_SLOTS as TTL } from './definition-transaction';

type Queries = Pick<DataSource, 'query'>;

/**
 * Keeps one batch in flight across processes: a batch has landed or can no
 * longer land once the tip is past its TTL, and is visible once the gateway's
 * survey read is too. Until a first batch is stored, a new process assumes one
 * from a release that kept it in memory.
 */
export class BatchGuard {
  private startTtl?: number;

  async blocks(db: Queries, tipSlot: number, readSlot: number) {
    const [last] = await db.query<{ expires_slot: string }[]>(
      `SELECT expires_slot FROM voting_center_fee_transaction
        WHERE role = 'survey_batch' ORDER BY expires_slot DESC LIMIT 1`,
    );
    const ttl = last
      ? Number(last.expires_slot)
      : (this.startTtl ??= tipSlot + TTL);
    return tipSlot <= ttl || readSlot <= ttl;
  }

  /**
   * Call under lock 575, before the batch is submitted. The row stays pending
   * whatever the submission returns, since the batch may land until its TTL.
   */
  async hold(
    db: Queries,
    keyHash: string,
    batch: { hash: string; unsignedTx: string; inputs: string[]; ttl: number },
  ) {
    await db.query(
      `INSERT INTO voting_center_fee_transaction
        (tx_hash, role, credential, mode, state, unsigned_tx, expires_slot, wallet_signers, fee_inputs, platform_key)
       VALUES ($1, 'survey_batch', $2, 'sponsored', 'pending', $3, $4, '{}', $5, $2)`,
      [batch.hash, keyHash, batch.unsignedTx, batch.ttl, batch.inputs],
    );
  }
}
