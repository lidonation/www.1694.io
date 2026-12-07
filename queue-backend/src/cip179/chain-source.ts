import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { CIP179_LABEL, Credential, ROLE } from './payload';

/** 1694.io note-key announcements (UI Build 15.5, #578); format in docs/specs/574-cip179-survey-index.md. */
export const NOTE_KEY_LABEL = 16941;
export const INDEXED_LABELS = [CIP179_LABEL, NOTE_KEY_LABEL] as const;

export type Network = 'mainnet' | 'preview';

export interface ChainTip {
  blockHash: string;
  slot: bigint;
  epoch: number;
  maxTxId: bigint;
}
export interface MetadataRow {
  txId: bigint;
  txHash: string;
  txIndex: number;
  slot: bigint;
  epoch: number;
  blockHash: string;
  label: number;
  bytes: Uint8Array;
  invalidBefore: bigint | null;
  invalidHereafter: bigint | null;
}
export interface TxPoint {
  txId: bigint;
  blockHash: string;
  slot: bigint;
  epoch: number;
}
export interface ChainVote {
  action: string;
  role: number;
  credential: Credential;
}

/** The db-sync reads the CIP-179 index needs. */
export interface Cip179Chain {
  tip(): Promise<ChainTip | null>;
  blockExists(hash: string): Promise<boolean>;
  existingBlocks(hashes: string[]): Promise<Set<string>>;
  /** The newest transaction at or before `txId`, for the cursor. */
  pointAtOrBefore(txId: bigint): Promise<TxPoint | null>;
  /** The newest transaction in a block at or before `slot`; null before the first. */
  pointAtSlot(slot: bigint): Promise<TxPoint | null>;
  metadata(afterTxId: bigint, upToTxId: bigint): Promise<MetadataRow[]>;
  signers(txId: bigint): Promise<Set<string>>;
  votes(txId: bigint): Promise<ChainVote[]>;
  /** A script's cardano-cli JSON when it is a native script, 'plutus' for Plutus, null when unknown. */
  script(hash: string): Promise<unknown>;
  /** Whether a credential holds a role using certificates before `beforeTxId`, in epoch `epoch`. */
  roleHeld(
    role: number,
    credential: Credential,
    beforeTxId: bigint,
    epoch: number,
  ): Promise<boolean>;
  /** The first transaction id of `epoch`, or null while the epoch has none. */
  firstTxOfEpoch(epoch: number): Promise<bigint | null>;
}

const VOTER_ROLE: Record<string, number> = {
  ConstitutionalCommittee: ROLE.CC,
  DRep: ROLE.DREP,
  SPO: ROLE.SPO,
};

export const TIP_SQL = `SELECT encode(hash,'hex') AS block_hash, slot_no::text AS slot, epoch_no AS epoch,
  (SELECT max(id) FROM tx)::text AS max_tx_id, (SELECT network_name FROM meta LIMIT 1) AS network
  FROM block WHERE slot_no IS NOT NULL ORDER BY id DESC LIMIT 1`;

export const METADATA_SQL = `SELECT t.id::text AS tx_id, encode(t.hash,'hex') AS tx_hash, t.block_index AS tx_index,
  b.slot_no::text AS slot, b.epoch_no AS epoch, encode(b.hash,'hex') AS block_hash,
  m.key::text AS label, m.bytes, t.invalid_before::text AS invalid_before,
  t.invalid_hereafter::text AS invalid_hereafter
  FROM tx_metadata m JOIN tx t ON t.id = m.tx_id JOIN block b ON b.id = t.block_id
  WHERE m.tx_id > $1 AND m.tx_id <= $2 AND m.key = ANY($3::numeric[])
    AND t.valid_contract IS NOT false
  ORDER BY m.tx_id, m.key`;

export const POINT_SQL = `SELECT t.id::text AS tx_id, encode(b.hash,'hex') AS block_hash, b.slot_no::text AS slot,
  b.epoch_no AS epoch FROM tx t JOIN block b ON b.id = t.block_id WHERE t.id <= $1 ORDER BY t.id DESC LIMIT 1`;

export const SLOT_POINT_SQL = `SELECT t.id::text AS tx_id, encode(b.hash,'hex') AS block_hash, b.slot_no::text AS slot,
  b.epoch_no AS epoch FROM tx t JOIN block b ON b.id = t.block_id
  WHERE t.block_id <= (SELECT id FROM block WHERE slot_no <= $1 ORDER BY slot_no DESC LIMIT 1)
  ORDER BY t.block_id DESC, t.id DESC LIMIT 1`;

export const SIGNERS_SQL = `SELECT encode(hash,'hex') AS hash FROM extra_key_witness WHERE tx_id = $1`;

/** Votes the ledger accepted in the transaction, with the voter's credential. */
export const VOTES_SQL = `SELECT encode(gt.hash,'hex') || '#' || gp.index AS action, vp.voter_role::text AS voter_role,
  encode(COALESCE(dh.raw, ph.hash_raw, ch.raw),'hex') AS voter_hash,
  COALESCE(dh.has_script, ch.has_script, false) AS voter_script
  FROM voting_procedure vp
  JOIN gov_action_proposal gp ON gp.id = vp.gov_action_proposal_id
  JOIN tx gt ON gt.id = gp.tx_id
  LEFT JOIN drep_hash dh ON dh.id = vp.drep_voter
  LEFT JOIN pool_hash ph ON ph.id = vp.pool_voter
  LEFT JOIN committee_hash ch ON ch.id = vp.committee_voter
  WHERE vp.tx_id = $1 AND vp.invalid IS NULL`;

export const SCRIPT_SQL = `SELECT type::text AS type, json FROM script WHERE hash = decode($1,'hex')
  ORDER BY (type::text = 'timelock') DESC, id LIMIT 1`;

/** The newest DRep registration or retirement decides; updates (null deposit) do not. */
export const DREP_HELD_SQL = `SELECT r.deposit > 0 AS held FROM drep_registration r
  JOIN drep_hash h ON h.id = r.drep_hash_id
  WHERE h.raw = decode($1,'hex') AND h.has_script = $2 AND r.tx_id < $3 AND r.deposit IS NOT NULL
  ORDER BY r.tx_id DESC, r.cert_index DESC LIMIT 1`;

/** Registered, and no retirement in force that a later registration has not cancelled. */
export const SPO_HELD_SQL = `SELECT EXISTS (SELECT 1 FROM pool_update u WHERE u.hash_id = p.id AND u.registered_tx_id < $2)
  AND NOT EXISTS (SELECT 1 FROM pool_retire r WHERE r.hash_id = p.id AND r.announced_tx_id < $2
    AND r.retiring_epoch <= $3 AND NOT EXISTS (SELECT 1 FROM pool_update u2 WHERE u2.hash_id = p.id
      AND u2.registered_tx_id > r.announced_tx_id AND u2.registered_tx_id < $2)) AS held
  FROM pool_hash p WHERE p.hash_raw = decode($1,'hex')`;

/** The hot credential is a cold key's newest authorization, not resigned, and the cold key sits on the committee in force. */
export const CC_HELD_SQL = `WITH hot AS (SELECT id FROM committee_hash WHERE raw = decode($1,'hex') AND has_script = $2),
  latest AS (SELECT DISTINCT ON (r.cold_key_id) r.cold_key_id, r.hot_key_id, r.tx_id, r.cert_index
    FROM committee_registration r
    WHERE r.tx_id < $3 AND r.cold_key_id IN (SELECT cold_key_id FROM committee_registration
      WHERE hot_key_id IN (SELECT id FROM hot) AND tx_id < $3)
    ORDER BY r.cold_key_id, r.tx_id DESC, r.cert_index DESC)
  SELECT EXISTS (SELECT 1 FROM latest a WHERE a.hot_key_id IN (SELECT id FROM hot)
    AND NOT EXISTS (SELECT 1 FROM committee_de_registration d WHERE d.cold_key_id = a.cold_key_id
      AND d.tx_id < $3 AND (d.tx_id, d.cert_index) > (a.tx_id, a.cert_index))
    AND EXISTS (SELECT 1 FROM committee_member m WHERE m.committee_hash_id = a.cold_key_id
      AND m.expiration_epoch >= $4 AND m.committee_id = (SELECT committee_id FROM epoch_state
        WHERE epoch_no <= $4 AND committee_id IS NOT NULL ORDER BY epoch_no DESC LIMIT 1))) AS held`;

/** Registered (newest of registration and deregistration) and delegated to a pool or a DRep since. */
export const STAKEHOLDER_HELD_SQL = `WITH addr AS (SELECT id FROM stake_address WHERE hash_raw = decode($1,'hex')),
  reg AS (SELECT tx_id, cert_index, true AS registered FROM stake_registration
      WHERE addr_id IN (SELECT id FROM addr) AND tx_id < $2
    UNION ALL SELECT tx_id, cert_index, false FROM stake_deregistration
      WHERE addr_id IN (SELECT id FROM addr) AND tx_id < $2
    ORDER BY tx_id DESC, cert_index DESC LIMIT 1)
  SELECT COALESCE((SELECT registered FROM reg), false) AND EXISTS (
    SELECT 1 FROM reg, (SELECT tx_id, cert_index FROM delegation WHERE addr_id IN (SELECT id FROM addr)
      UNION ALL SELECT tx_id, cert_index FROM delegation_vote WHERE addr_id IN (SELECT id FROM addr)) d
    WHERE d.tx_id < $2 AND (d.tx_id, d.cert_index) > (reg.tx_id, reg.cert_index)) AS held`;

export const FIRST_TX_OF_EPOCH_SQL = `SELECT t.id::text AS tx_id FROM tx t
  WHERE t.block_id >= (SELECT min(id) FROM block WHERE epoch_no = $1)
  ORDER BY t.block_id, t.id LIMIT 1`;

/** Stake address bytes: header (key or script, network) then the 28-byte credential. */
export function stakeAddressHex(network: Network, c: Credential): string {
  const header = (c.kind === 1 ? 0xf0 : 0xe0) | (network === 'mainnet' ? 1 : 0);
  return header.toString(16) + c.hash;
}

/** A plain query function, so the index and db-sync reads work over any PostgreSQL client. */
export type Query = <T = unknown>(
  sql: string,
  params?: unknown[],
) => Promise<T[]>;
const big = (v: string | null) => (v === null ? null : BigInt(v));
interface PointRow {
  tx_id: string;
  block_hash: string;
  slot: string;
  epoch: number;
}
const txPoint = (row: PointRow): TxPoint => ({
  txId: BigInt(row.tx_id),
  blockHash: row.block_hash,
  slot: BigInt(row.slot),
  epoch: row.epoch,
});

/** db-sync reads over a plain query function, so tests can use any PostgreSQL. */
export function dbSyncChain(query: Query, network: Network): Cip179Chain {
  const chain: Cip179Chain = {
    async tip() {
      const [row] = await query<{
        block_hash: string;
        slot: string;
        epoch: number;
        max_tx_id: string | null;
        network: string | null;
      }>(TIP_SQL);
      if (!row || row.network !== network || row.max_tx_id === null)
        return null;
      return {
        blockHash: row.block_hash,
        slot: BigInt(row.slot),
        epoch: row.epoch,
        maxTxId: BigInt(row.max_tx_id),
      };
    },
    async blockExists(hash) {
      return (await chain.existingBlocks([hash])).has(hash);
    },
    async existingBlocks(hashes) {
      if (!hashes.length) return new Set();
      const rows = await query<{ hash: string }>(
        `SELECT encode(hash,'hex') AS hash FROM block WHERE hash = ANY($1::bytea[])`,
        [hashes.map((h) => Buffer.from(h, 'hex'))],
      );
      return new Set(rows.map((r) => r.hash));
    },
    async pointAtOrBefore(txId) {
      const [row] = await query<PointRow>(POINT_SQL, [txId.toString()]);
      return row ? txPoint(row) : null;
    },
    async pointAtSlot(slot) {
      const [row] = await query<PointRow>(SLOT_POINT_SQL, [slot.toString()]);
      return row ? txPoint(row) : null;
    },
    async metadata(afterTxId, upToTxId) {
      const rows = await query<{
        tx_id: string;
        tx_hash: string;
        tx_index: number;
        slot: string;
        epoch: number;
        block_hash: string;
        label: string;
        bytes: Buffer;
        invalid_before: string | null;
        invalid_hereafter: string | null;
      }>(METADATA_SQL, [
        afterTxId.toString(),
        upToTxId.toString(),
        [...INDEXED_LABELS],
      ]);
      return rows.map((r) => ({
        txId: BigInt(r.tx_id),
        txHash: r.tx_hash,
        txIndex: r.tx_index,
        slot: BigInt(r.slot),
        epoch: r.epoch,
        blockHash: r.block_hash,
        label: Number(r.label),
        bytes: new Uint8Array(r.bytes),
        invalidBefore: big(r.invalid_before),
        invalidHereafter: big(r.invalid_hereafter),
      }));
    },
    async signers(txId) {
      const rows = await query<{ hash: string }>(SIGNERS_SQL, [
        txId.toString(),
      ]);
      return new Set(rows.map((r) => r.hash));
    },
    async votes(txId) {
      const rows = await query<{
        action: string;
        voter_role: string;
        voter_hash: string | null;
        voter_script: boolean;
      }>(VOTES_SQL, [txId.toString()]);
      return rows
        .filter((r) => r.voter_hash && r.voter_role in VOTER_ROLE)
        .map((r) => ({
          action: r.action,
          role: VOTER_ROLE[r.voter_role],
          credential: { kind: r.voter_script ? 1 : 0, hash: r.voter_hash },
        }));
    },
    async script(hash) {
      const [row] = await query<{ type: string; json: unknown }>(SCRIPT_SQL, [
        hash,
      ]);
      if (!row) return null;
      if (row.type === 'timelock') return row.json ?? null;
      return row.type.startsWith('plutus') ? 'plutus' : null;
    },
    async roleHeld(role, credential, beforeTxId, epoch) {
      const before = beforeTxId.toString();
      const script = credential.kind === 1;
      let rows: { held: boolean | null }[];
      switch (role) {
        case ROLE.DREP:
          rows = await query(DREP_HELD_SQL, [credential.hash, script, before]);
          break;
        case ROLE.SPO:
          // Pool cold credentials are key hashes.
          if (script) return false;
          rows = await query(SPO_HELD_SQL, [credential.hash, before, epoch]);
          break;
        case ROLE.CC:
          rows = await query(CC_HELD_SQL, [
            credential.hash,
            script,
            before,
            epoch,
          ]);
          break;
        case ROLE.STAKEHOLDER:
          rows = await query(STAKEHOLDER_HELD_SQL, [
            stakeAddressHex(network, credential),
            before,
          ]);
          break;
        case ROLE.KEYHOLDER:
          // Any payment credential; further eligibility is off-chain (CIP-179).
          return true;
        default:
          return false;
      }
      return rows[0]?.held === true;
    },
    async firstTxOfEpoch(epoch) {
      const [row] = await query<{ tx_id: string }>(FIRST_TX_OF_EPOCH_SQL, [
        epoch,
      ]);
      return row ? BigInt(row.tx_id) : null;
    },
  };
  return chain;
}

/** Read-only db-sync connection, gated like the API's history source. */
@Injectable()
export class Cip179ChainSource implements OnModuleDestroy {
  private db?: Promise<DataSource>;
  constructor(private readonly config: ConfigService) {}

  network(): Network | null {
    const network = this.config.get<string>('VOTER_HISTORY_NETWORK');
    if (
      (network !== 'preview' && network !== 'mainnet') ||
      network !== this.config.get<string>('CARDANO_NETWORK') ||
      this.config.get<string>('VOTER_HISTORY_DBSYNC_COMPLETE') !== 'true' ||
      !this.config.get<string>('VOTER_HISTORY_DBSYNC_URL')
    )
      return null;
    return network;
  }

  chain(): Cip179Chain | null {
    const network = this.network();
    if (!network) return null;
    return dbSyncChain(async (sql, params) => {
      const db = await this.connection();
      return db.query(sql, params);
    }, network);
  }

  private connection(): Promise<DataSource> {
    if (this.db === undefined) {
      const url = this.config.get<string>('VOTER_HISTORY_DBSYNC_URL');
      const parsed = new URL(url);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol))
        throw new Error('Invalid db-sync source');
      const db = new DataSource({
        type: 'postgres',
        url,
        entities: [],
        logging: false,
        extra: {
          max: 2,
          connectionTimeoutMillis: 5000,
          statement_timeout: 30_000,
          idle_in_transaction_session_timeout: 30_000,
        },
      });
      this.db = db.initialize().catch((error: unknown) => {
        this.db = undefined;
        throw error;
      });
    }
    return this.db;
  }

  async onModuleDestroy() {
    const pending = this.db;
    if (pending === undefined) return;
    const db = await pending.catch((): undefined => undefined);
    if (db?.isInitialized) await db.destroy();
  }
}
