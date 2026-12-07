import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';
import { DataSource } from 'typeorm';
import type { BudgetSnapshotReader } from './budget-interaction.contract';
import type {
  BudgetCloseCapture,
  BudgetClosePoll,
  BudgetFinalTally,
  BudgetSnapshotReference,
} from './budget-snapshot.contract';
import { materializeBudgetClose } from './budget-snapshot';
import type { DrepPollPowers } from '../funding-groups/drep-poll-powers';

type CloseRow = {
  id: string;
  epoch: number | null;
  captured_at: Date;
  source: string;
  threshold: BudgetCloseCapture['threshold'];
  powers: BudgetCloseCapture['powers'];
};

/**
 * Freezes the close-time DRep powers of a `drep-poll` cycle the caller has just
 * closed in this transaction. Returns false, writing nothing, for any other
 * mechanism, a cycle that is not closed, or one already captured.
 */
export async function recordBudgetCycleClose(
  manager: EntityManager,
  group: string,
  cycle: string,
  capture: DrepPollPowers,
): Promise<boolean> {
  if (!manager.queryRunner?.isTransactionActive)
    throw new Error('A close transaction is required.');
  const rows: unknown[] = await manager.query(
    `INSERT INTO budget_cycle_close(id,group_slug,cycle_slug,close_txid,captured_at,epoch,source,threshold,powers)
     SELECT md5(c.group_slug||'/'||c.slug||'/'||txid_current()::text||'/'||clock_timestamp()::text),
       c.group_slug,c.slug,txid_current(),clock_timestamp(),$3,$4,c.record->'pollThreshold',$5::jsonb
     FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug
     WHERE c.group_slug=$1 AND c.slug=$2 AND c.record->>'state'='closed'
       AND g.record->'mechanism'->>'kind'='drep-poll'
       AND NOT EXISTS(SELECT 1 FROM budget_cycle_close x WHERE x.group_slug=c.group_slug AND x.cycle_slug=c.slug)
     RETURNING id`,
    [
      group,
      cycle,
      capture.epoch,
      capture.source,
      JSON.stringify(capture.powers),
    ],
  );
  return rows.length > 0;
}

/** Internal producer hook only. The caller must fence the complete upstream cycle
 * response set at closure and call inside the very transaction changing cycle state.
 * It is NOT a historical import or an HTTP endpoint. Without that source, omit this
 * hook: power capture alone never publishes a final result.
 */
export async function stageBudgetCycleClose(
  manager: EntityManager,
  group: string,
  cycle: string,
  polls: BudgetClosePoll[],
): Promise<void> {
  if (!manager.queryRunner?.isTransactionActive)
    throw new Error('A close transaction is required.');
  const [row]: CloseRow[] = await manager.query(
    `
    SELECT c.* FROM budget_cycle_close c JOIN funding_cycles f ON f.group_slug=c.group_slug AND f.slug=c.cycle_slug
    WHERE c.group_slug=$1 AND c.cycle_slug=$2 AND c.close_txid=txid_current() AND f.record->>'state'='closed' FOR UPDATE OF c`,
    [group, cycle],
  );
  if (!row || row.epoch === null)
    throw new ServiceUnavailableException(
      'A referenced close-time power capture is required.',
    );
  const existing: unknown[] = await manager.query(
    'SELECT 1 FROM budget_cycle_capture WHERE snapshot_id=$1',
    [row.id],
  );
  if (existing.length) return;
  const captured: unknown[] = await manager.query(
    `SELECT 1 FROM budget_cycle_capture p, jsonb_array_elements(p.results) r
    WHERE r->>'pollId' = ANY($1::text[]) LIMIT 1`,
    [polls.map((poll) => poll.pollId)],
  );
  if (captured.length)
    throw new Error('A poll already belongs to another close capture.');
  const results = materializeBudgetClose({
    reference: {
      id: row.id,
      epoch: row.epoch,
      capturedAt: row.captured_at.toISOString(),
      source: row.source,
    },
    threshold: row.threshold,
    powers: row.powers,
    polls,
  });
  await manager.query(
    'INSERT INTO budget_cycle_capture(snapshot_id,results) VALUES($1,$2::jsonb)',
    [row.id, JSON.stringify(results)],
  );
}

@Injectable()
export class BudgetSnapshotStore implements BudgetSnapshotReader {
  constructor(@InjectDataSource() private readonly db: DataSource) {}
  async readCycle(
    group: string,
    cycle: string,
  ): Promise<BudgetSnapshotReference | null> {
    const [row]: Omit<CloseRow, 'threshold' | 'powers'>[] = await this.db.query(
      `SELECT c.id,c.epoch,c.captured_at,c.source FROM budget_cycle_close c
      JOIN budget_cycle_snapshot s ON s.id=c.id WHERE c.group_slug=$1 AND c.cycle_slug=$2`,
      [group, cycle],
    );
    return row && row.epoch !== null
      ? {
          id: row.id,
          epoch: row.epoch,
          capturedAt: row.captured_at.toISOString(),
          source: row.source,
        }
      : null;
  }
  async read(
    proposalId: string,
    pollId: string,
  ): Promise<BudgetFinalTally | null> {
    return this.lookup(proposalId, pollId);
  }
  async readProposal(proposalId: string): Promise<BudgetFinalTally | null> {
    return this.lookup(proposalId);
  }
  private async lookup(
    proposalId: string,
    pollId?: string,
  ): Promise<BudgetFinalTally | null> {
    const rows: { result: BudgetFinalTally }[] = await this.db.query(
      `
      SELECT r.result FROM budget_poll_result r JOIN budget_cycle_snapshot s ON s.id=r.snapshot_id
      WHERE r.proposal_id=$1 ${pollId === undefined ? '' : 'AND r.poll_id=$2'}`,
      pollId === undefined ? [proposalId] : [proposalId, pollId],
    );
    if (rows.length > 1)
      throw new ServiceUnavailableException(
        'The final poll selection is ambiguous.',
      );
    return rows[0]?.result ?? null;
  }
}
