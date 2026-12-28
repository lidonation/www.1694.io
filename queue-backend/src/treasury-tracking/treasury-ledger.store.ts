import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { TransactionChanges } from './transaction-reader';
import type {
  InstanceLedger,
  TrackedInstance,
  TreasuryTransaction,
} from './treasury-ledger.types';

/** The stored transactions of the tracked contracts, and the rows worked out from them (#868). */
@Injectable()
export class TreasuryLedgerStore {
  constructor(private readonly db: DataSource) {}

  instances(network: string): Promise<TrackedInstance[]> {
    return this.db.query(
      `SELECT instance_id AS "instanceId",treasury_script_hash AS "treasuryScriptHash",
              vendor_script_hash AS "vendorScriptHash",read_block AS "readBlock"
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

  /** Saves one instance in one database transaction. `tip` is null when it could not be read this time. */
  async save(
    network: string,
    instance: TrackedInstance,
    changes: TransactionChanges,
    tip: number | null,
    ledger: InstanceLedger,
  ): Promise<void> {
    const key = [network, instance.instanceId];
    await this.db.transaction(async (db) => {
      // Two runs can overlap. The one that started from older rows must not win.
      const [current] = await db.query<{ read_block: number | null }[]>(
        `SELECT read_block FROM treasury_contract WHERE network=$1 AND instance_id=$2 FOR UPDATE`,
        key,
      );
      if (current?.read_block !== instance.readBlock)
        throw new Error('Another run saved this contract first');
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
      if (tip !== null)
        await db.query(
          `UPDATE treasury_contract SET read_block=$3,read_at=now() WHERE network=$1 AND instance_id=$2`,
          [...key, tip],
        );
    });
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
