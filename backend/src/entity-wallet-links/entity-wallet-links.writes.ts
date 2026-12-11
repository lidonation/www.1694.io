import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { LinkMethod } from './entity-wallet-links.contract';

type Db = Pick<EntityManager, 'query'>;

export interface LiveLink {
  entityId: string;
  network: string;
  actionRef: string;
  stakeAddress: string;
  addressKind: 'key' | 'native_script' | 'plutus_script';
  method: LinkMethod;
  attemptId: string;
}

/**
 * Points the action's one live link at this proof: an existing link is proved
 * again, otherwise a new one is inserted and counted on the entity. Call it
 * inside the transaction that holds the entity's row lock.
 */
export async function upsertLiveLink(m: Db, link: LiveLink): Promise<string> {
  const [live] = await m.query<{ id: string }[]>(
    `SELECT id::text FROM entity_wallet_links WHERE entity_id=$1 AND network=$2 AND action_ref=$3 AND state='linked' FOR UPDATE`,
    [link.entityId, link.network, link.actionRef],
  );
  if (live) {
    await m.query(
      `UPDATE entity_wallet_links SET stake_address=$2,address_kind=$3,method=$4,proved_at=clock_timestamp(),attempt_id=$5 WHERE id=$1`,
      [
        live.id,
        link.stakeAddress,
        link.addressKind,
        link.method,
        link.attemptId,
      ],
    );
    return live.id;
  }
  const id = randomUUID();
  await m.query(
    `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
    VALUES($1,$2,$3,$4,$5,$6,'linked',$7,clock_timestamp(),$8)`,
    [
      id,
      link.entityId,
      link.network,
      link.actionRef,
      link.stakeAddress,
      link.addressKind,
      link.method,
      link.attemptId,
    ],
  );
  await m.query(
    'UPDATE entities SET active_wallet_link_count=active_wallet_link_count+1 WHERE id=$1',
    [link.entityId],
  );
  return id;
}
