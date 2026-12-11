import { randomUUID } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import {
  FOUND_PROOF_RECORD,
  type OpenChallenge,
  type ProofKind,
  type Refusal,
  type ScriptType,
  type TransactionDetail,
} from './proof-evidence';

export type FoundAttempt = OpenChallenge & {
  txHash: string;
  blockHash: string;
  blockHeight: number;
  scriptType: ScriptType;
};
export interface FoundEvidence {
  detail: TransactionDetail;
  kind: ProofKind;
  scriptHash: string;
  scriptType: ScriptType;
  scriptSize: number | null;
  scriptCbor: string | null;
  metadata: unknown;
  depth: number;
}

type Db = Pick<EntityManager, 'query'>;
/** TypeORM answers an UPDATE with `[rows, count]`; the changed rows are what count here. */
async function changed(db: Db, sql: string, params: unknown[]) {
  const result: unknown = await db.query(sql, params);
  return Array.isArray(result) && Array.isArray(result[0])
    ? (result[0] as unknown[])
    : (result as unknown[]);
}

const OPEN_SQL = `SELECT id::text,entity_id AS "entityId",network,action_ref AS "actionRef",
    stake_address AS "stakeAddress",address_kind AS "addressKind",nonce,issued_at AS "issuedAt",
    expires_at AS "expiresAt",state,tx_hash AS "txHash",block_hash AS "blockHash",
    block_height::text AS "blockHeight",script_type AS "scriptType"
  FROM entity_wallet_link_attempts
  WHERE network=$1 AND route='transaction'
    AND (state='found' OR (state='pending' AND expires_at>clock_timestamp()-interval '1 day'))
  ORDER BY issued_at,id`;

/**
 * Every write is guarded by the state it moves from, so a second run, a restart
 * or a concurrent worker changes nothing twice: one challenge, at most one link.
 */
export class WalletLinkProofRepository {
  constructor(private readonly db: DataSource) {}

  async open(network: string) {
    const rows = await this.db.query<
      (OpenChallenge & {
        state: 'pending' | 'found';
        txHash: string | null;
        blockHash: string | null;
        blockHeight: string | null;
        scriptType: ScriptType | null;
      })[]
    >(OPEN_SQL, [network]);
    return rows.map((row) => ({
      ...row,
      issuedAt: new Date(row.issuedAt),
      expiresAt: new Date(row.expiresAt),
      blockHeight: row.blockHeight === null ? null : Number(row.blockHeight),
    }));
  }

  async found(id: string, evidence: FoundEvidence) {
    const rows = await changed(
      this.db,
      `UPDATE entity_wallet_link_attempts SET state='found',tx_hash=$2,tx_index=$3,block_hash=$4,block_height=$5,
        block_time=$6,proof_kind=$7,script_hash=$8,script_type=$9,script_size=$10,script_cbor=$11,metadata=$12::jsonb,
        depth=$13,found_at=clock_timestamp(),checked_at=clock_timestamp()
      WHERE id=$1 AND state='pending' RETURNING id`,
      [
        id,
        evidence.detail.hash,
        evidence.detail.index,
        evidence.detail.block,
        evidence.detail.blockHeight,
        evidence.detail.blockTime,
        evidence.kind,
        evidence.scriptHash,
        evidence.scriptType,
        evidence.scriptSize,
        evidence.scriptCbor,
        JSON.stringify({ '1694': evidence.metadata }),
        evidence.depth,
      ],
    );
    return rows.length > 0;
  }

  async refuse(
    id: string,
    failure: Refusal | 'rolled_back',
    from: 'pending' | 'found',
  ) {
    const rows = await changed(
      this.db,
      `UPDATE entity_wallet_link_attempts SET state='failed',failure=$2,decided_at=clock_timestamp(),checked_at=clock_timestamp()
      WHERE id=$1 AND state=$3 RETURNING id`,
      [id, failure, from],
    );
    return rows.length > 0;
  }

  /** A rolled-back transaction un-finds itself; nothing was ever public. */
  async unfind(id: string) {
    const rows = await changed(
      this.db,
      `UPDATE entity_wallet_link_attempts SET state='pending',tx_hash=NULL,tx_index=NULL,block_hash=NULL,block_height=NULL,
        block_time=NULL,proof_kind=NULL,script_hash=NULL,script_type=NULL,script_size=NULL,script_cbor=NULL,
        metadata=NULL,depth=NULL,found_at=NULL,checked_at=clock_timestamp()
      WHERE id=$1 AND state='found' RETURNING id`,
      [id],
    );
    return rows.length > 0;
  }

  async moved(id: string, detail: TransactionDetail) {
    await this.db.query(
      `UPDATE entity_wallet_link_attempts SET block_hash=$2,block_height=$3,block_time=$4,tx_index=$5,depth=NULL,checked_at=clock_timestamp()
      WHERE id=$1 AND state='found'`,
      [id, detail.block, detail.blockHeight, detail.blockTime, detail.index],
    );
  }

  async depth(id: string, depth: number) {
    await this.db.query(
      `UPDATE entity_wallet_link_attempts SET depth=$2,checked_at=clock_timestamp() WHERE id=$1 AND state='found'`,
      [id, depth],
    );
  }

  /** Requirement 10: a Plutus script waits for a person; no link is made here. */
  async toReview(id: string, depth: number) {
    const rows = await changed(
      this.db,
      `UPDATE entity_wallet_link_attempts SET state='review',depth=$2,checked_at=clock_timestamp()
      WHERE id=$1 AND state='found' AND script_type LIKE 'plutus%' RETURNING id`,
      [id, depth],
    );
    return rows.length > 0;
  }

  /** A native script deep enough: the link, its count and its Record entry commit together. */
  async link(attempt: FoundAttempt, depth: number): Promise<string | null> {
    return this.db.transaction(async (m: EntityManager) => {
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        attempt.entityId,
      ]);
      const [row] = await changed(
        m,
        `UPDATE entity_wallet_link_attempts SET state='proved',depth=$2,decided_at=clock_timestamp(),checked_at=clock_timestamp()
        WHERE id=$1 AND state='found' AND script_type='timelock' RETURNING id`,
        [attempt.id, depth],
      );
      if (!row) return null;
      const [live] = await m.query<{ id: string }[]>(
        `SELECT id::text FROM entity_wallet_links WHERE entity_id=$1 AND network=$2 AND action_ref=$3 AND state='linked' FOR UPDATE`,
        [attempt.entityId, attempt.network, attempt.actionRef],
      );
      let linkId = live?.id;
      if (linkId) {
        await m.query(
          `UPDATE entity_wallet_links SET stake_address=$2,address_kind='native_script',method='transaction',proved_at=clock_timestamp(),attempt_id=$3 WHERE id=$1`,
          [linkId, attempt.stakeAddress, attempt.id],
        );
      } else {
        linkId = randomUUID();
        await m.query(
          `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
          VALUES($1,$2,$3,$4,$5,'native_script','linked','transaction',clock_timestamp(),$6)`,
          [
            linkId,
            attempt.entityId,
            attempt.network,
            attempt.actionRef,
            attempt.stakeAddress,
            attempt.id,
          ],
        );
        await m.query(
          'UPDATE entities SET active_wallet_link_count=active_wallet_link_count+1 WHERE id=$1',
          [attempt.entityId],
        );
      }
      await m.query(
        `INSERT INTO entity_records(entity_id,change,author) VALUES($1,$2,'The entity')`,
        [attempt.entityId, FOUND_PROOF_RECORD],
      );
      return linkId;
    });
  }
}
