import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { RegistryScripts } from './registry-datum';

/** A script that received an enacted withdrawal, and the first action that paid it. */
export interface ReceivingScript {
  scriptHash: string;
  actionRef: string;
}

export interface TreasuryInstance extends RegistryScripts {
  instanceId: string;
  /** The published name, from the note on the transaction that holds the registry. */
  label: string | null;
  registryTx: string;
  registryBlock: number;
}

@Injectable()
export class TreasuryContractStore {
  constructor(private readonly db: DataSource) {}

  async trackedScripts(network: string): Promise<Set<string>> {
    const rows = await this.db.query<{ hash: string }[]>(
      `SELECT treasury_script_hash AS hash FROM treasury_contract
       WHERE network=$1 AND instance_id IS NOT NULL`,
      [network],
    );
    return new Set(rows.map(({ hash }) => hash));
  }

  /** Starts tracking a contract, new or until now unknown. A tracked one is never changed. */
  async track(
    network: string,
    instance: TreasuryInstance,
    actionRef: string,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO treasury_contract
        (network,treasury_script_hash,first_action_ref,instance_id,vendor_script_hash,label,registry_tx,registry_block)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT(network,treasury_script_hash) DO UPDATE SET
         instance_id=EXCLUDED.instance_id,vendor_script_hash=EXCLUDED.vendor_script_hash,
         label=EXCLUDED.label,registry_tx=EXCLUDED.registry_tx,registry_block=EXCLUDED.registry_block
       WHERE treasury_contract.instance_id IS NULL`,
      [
        network,
        instance.treasuryScriptHash,
        actionRef,
        instance.instanceId,
        instance.vendorScriptHash,
        instance.label,
        instance.registryTx,
        instance.registryBlock,
      ],
    );
  }

  /** Records contracts nobody can identify yet; returns the hashes not seen before. */
  async recordUnknown(
    network: string,
    scripts: readonly ReceivingScript[],
  ): Promise<string[]> {
    if (!scripts.length) return [];
    const rows = await this.db.query<{ hash: string }[]>(
      `INSERT INTO treasury_contract(network,treasury_script_hash,first_action_ref)
       SELECT $1,s.hash,s.action FROM unnest($2::text[],$3::text[]) AS s(hash,action)
       ON CONFLICT DO NOTHING RETURNING treasury_script_hash AS hash`,
      [
        network,
        scripts.map(({ scriptHash }) => scriptHash),
        scripts.map(({ actionRef }) => actionRef),
      ],
    );
    return rows.map(({ hash }) => hash);
  }
}
