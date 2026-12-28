import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { TransactionChanges } from './transaction-reader';
import type {
  Holdings,
  InstanceLedger,
  TrackedInstance,
  TreasuryTransaction,
} from './treasury-ledger.types';

/** A tracked contract whose balance changed between good and bad since its last alert. */
export interface BalanceAlert {
  instanceId: string;
  label: string | null;
  /** Null when it balances again. */
  problem: string | null;
  readBlock: number | null;
  readAt: Date | null;
}

/** The stored transactions of the tracked contracts, and the rows worked out from them (#868). */
@Injectable()
export class TreasuryLedgerStore {
  constructor(private readonly db: DataSource) {}

  instances(network: string): Promise<TrackedInstance[]> {
    return this.db.query(
      `SELECT instance_id AS "instanceId",treasury_script_hash AS "treasuryScriptHash",
              vendor_script_hash AS "vendorScriptHash",read_block AS "readBlock",
              unbalanced_since IS NOT NULL AS unbalanced,xmin::text AS version
       FROM treasury_contract WHERE network=$1 AND instance_id IS NOT NULL ORDER BY instance_id`,
      [network],
    );
  }

  async transactions(
    network: string,
  ): Promise<Map<string, TreasuryTransaction[]>> {
    const rows = await this.db.query<
      (TreasuryTransaction & { instanceId: string })[]
    >(
      `SELECT instance_id AS "instanceId",tx_hash AS "txHash",block_hash AS "blockHash",
              block_height AS "blockHeight",block_index AS "blockIndex",block_time AS "blockTime",
              valid_from AS "validFrom",actions,inputs,outputs,withdrawn,donation,note
       FROM treasury_transaction WHERE network=$1`,
      [network],
    );
    const stored = new Map<string, TreasuryTransaction[]>();
    for (const { instanceId, ...tx } of rows) {
      const own = stored.get(instanceId) ?? [];
      stored.set(instanceId, own);
      own.push(tx);
    }
    return stored;
  }

  /**
   * Saves one instance in one database transaction. With a problem, the amounts, block
   * and time of the last read that balanced stay as they were.
   */
  async save(
    network: string,
    instance: TrackedInstance,
    changes: TransactionChanges,
    ledger: InstanceLedger,
    { tip, held, uncollected }: Holdings & { tip: number },
    problem: string | null,
  ): Promise<void> {
    const key = [network, instance.instanceId];
    await this.write(network, instance, async (db) => {
      const { added, removed } = changes;
      await db.query(
        `DELETE FROM treasury_transaction WHERE network=$1 AND instance_id=$2 AND tx_hash=ANY($3)`,
        [...key, [...removed, ...added.map(({ txHash }) => txHash)]],
      );
      for (const tx of added)
        await db.query(
          `INSERT INTO treasury_transaction
            (network,instance_id,tx_hash,block_hash,block_height,block_index,block_time,valid_from,
             actions,inputs,outputs,withdrawn,donation,note)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            ...key,
            tx.txHash,
            tx.blockHash,
            tx.blockHeight,
            tx.blockIndex,
            tx.blockTime,
            tx.validFrom,
            tx.actions,
            JSON.stringify(tx.inputs),
            JSON.stringify(tx.outputs),
            tx.withdrawn,
            tx.donation,
            tx.note === null ? null : JSON.stringify(tx.note),
          ],
        );
      // Projects first: the other two refer to them.
      await this.replace(db, 'treasury_project', key, ledger.projects);
      await this.replace(db, 'treasury_milestone', key, ledger.milestones);
      await this.replace(
        db,
        'treasury_contract_movement',
        key,
        ledger.movements,
      );
      if (problem !== null) await this.fail(db, key, problem);
      else
        await db.query(
          `UPDATE treasury_contract SET read_block=$3,read_at=now(),held=$4,uncollected=$5,
                  unbalanced_since=NULL,balance_problem=NULL
           WHERE network=$1 AND instance_id=$2`,
          [
            ...key,
            tip,
            JSON.stringify(
              Object.fromEntries(
                [...held].map(([asset, amount]) => [asset, `${amount}`]),
              ),
            ),
            `${uncollected}`,
          ],
        );
    });
  }

  /** Records a failed check when there is nothing to save. */
  async markUnbalanced(
    network: string,
    instance: TrackedInstance,
    problem: string,
  ): Promise<void> {
    await this.write(network, instance, (db) =>
      this.fail(db, [network, instance.instanceId], problem),
    );
  }

  /**
   * Hands over each alert that is due, one at a time. Its row stays locked meanwhile,
   * so no other run sends it too, and it stays due unless `deliver` says it was sent.
   */
  async deliverAlerts(
    network: string,
    deliver: (alert: BalanceAlert) => Promise<boolean>,
  ): Promise<void> {
    const due = 'balance_alerted<>(unbalanced_since IS NOT NULL)';
    const rows = await this.db.query<{ id: string }[]>(
      `SELECT instance_id AS id FROM treasury_contract WHERE network=$1 AND ${due} ORDER BY id`,
      [network],
    );
    for (const { id } of rows)
      await this.db.transaction(async (db) => {
        const [alert] = await db.query<BalanceAlert[]>(
          `SELECT instance_id AS "instanceId",label,balance_problem AS problem,
                  read_block AS "readBlock",read_at AS "readAt"
           FROM treasury_contract WHERE network=$1 AND instance_id=$2 AND ${due} FOR UPDATE SKIP LOCKED`,
          [network, id],
        );
        if (alert && (await deliver(alert)))
          await db.query(
            `UPDATE treasury_contract SET balance_alerted=$3 WHERE network=$1 AND instance_id=$2`,
            [network, id, alert.problem !== null],
          );
      });
  }

  /** Two runs can overlap. The one that started from older rows must not win. */
  private write(
    network: string,
    { instanceId, version }: TrackedInstance,
    work: (db: EntityManager) => Promise<void>,
  ): Promise<void> {
    return this.db.transaction(async (db) => {
      const [current] = await db.query<{ version: string }[]>(
        `SELECT xmin::text AS version FROM treasury_contract WHERE network=$1 AND instance_id=$2 FOR UPDATE`,
        [network, instanceId],
      );
      if (current?.version !== version)
        throw new Error('Another run saved this contract first');
      await work(db);
    });
  }

  private async fail(
    db: EntityManager,
    key: string[],
    problem: string,
  ): Promise<void> {
    await db.query(
      `UPDATE treasury_contract SET unbalanced_since=COALESCE(unbalanced_since,now()),balance_problem=$3
       WHERE network=$1 AND instance_id=$2`,
      [...key, problem],
    );
  }

  /** Makes an instance's rows in a derived table equal to `rows`, and writes nothing when they already are. */
  private async replace(
    db: EntityManager,
    table:
      'treasury_project' | 'treasury_milestone' | 'treasury_contract_movement',
    key: string[],
    rows: readonly object[],
  ): Promise<void> {
    const [network, instance_id] = key;
    const json = JSON.stringify(
      rows.map((row) => ({ network, instance_id, ...row })),
    );
    const next = `SELECT * FROM json_populate_recordset(NULL::${table},$3)`;
    const saved = `SELECT * FROM ${table} WHERE network=$1 AND instance_id=$2`;
    const [{ differs }] = await db.query<{ differs: boolean }[]>(
      `SELECT EXISTS((${next}) EXCEPT (${saved})) OR EXISTS((${saved}) EXCEPT (${next})) AS differs`,
      [...key, json],
    );
    if (!differs) return;
    await db.query(
      `DELETE FROM ${table} WHERE network=$1 AND instance_id=$2`,
      key,
    );
    await db.query(
      `INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table},$1)`,
      [json],
    );
  }
}
