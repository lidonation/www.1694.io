import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import { currentImpactKey, eventKey } from './voter-impact';
import { ChainHistorySource, parseCertificates } from './chain-history-source';
import type { ChainCertificate, ChainHistory } from './chain-history.types';

export const STORED_HISTORY_SQL = `SELECT h.current_key,h.certificate_count,h.through_slot::text,
  COALESCE(jsonb_agg(jsonb_build_object('tx_hash',c.tx_hash,'cert_index',c.cert_index,'tx_index',c.tx_index,
    'slot',c.slot::text,'epoch',c.epoch,'timestamp',c.timestamp,'event_type',c.event_type,
    'drep_id',c.drep_id,'chain_id',c.chain_id) ORDER BY c.slot,c.tx_index,c.cert_index)
    FILTER(WHERE c.tx_hash IS NOT NULL),'[]'::jsonb) AS certificates
  FROM voter_chain_history h LEFT JOIN voter_chain_certificate c USING(network,stake_address)
  WHERE h.network=$1 AND h.stake_address=$2 AND h.complete
    AND h.checked_at > clock_timestamp()-interval '60 seconds'
    AND h.checked_at <= clock_timestamp()
  GROUP BY h.network,h.stake_address`;
interface StoredHistory {
  current_key: string | null;
  certificate_count: number;
  through_slot: string;
  certificates: ChainCertificate[];
}
const logger = new Logger('VoterChainHistory');

function lastKey(certificates: ChainCertificate[]): string | null {
  const last = certificates.at(-1);
  if (!last?.drep_id || last.event_type === 'deregistration') return null;
  return eventKey({ drep_id: last.drep_id, chain_id: last.chain_id });
}
@Injectable()
export class ChainHistoryStore {
  private readonly active = new Map<
    string,
    Promise<ChainCertificate[] | null>
  >();
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly source: ChainHistorySource,
  ) {}
  async load(
    address: string,
    current: CurrentDelegation,
  ): Promise<ChainCertificate[] | null> {
    const network = this.source.network();
    if (!network || current.source !== 'blockfrost') return null;
    const key = `${network}:${address}:${currentImpactKey(current) ?? 'none'}`;
    const pending = this.active.get(key);
    if (pending !== undefined) return pending;
    if (this.active.size >= 32) return null;
    const promise = this.read(address, current, network).finally(() =>
      this.active.delete(key),
    );
    this.active.set(key, promise);
    return promise;
  }
  private async read(
    address: string,
    current: CurrentDelegation,
    network: ChainHistory['network'],
  ): Promise<ChainCertificate[] | null> {
    const currentKey = currentImpactKey(current);
    try {
      const [stored] = await this.db.query<StoredHistory[]>(
        STORED_HISTORY_SQL,
        [network, address],
      );
      if (stored && stored.current_key === currentKey) {
        const certificates = parseCertificates(stored.certificates);
        if (
          certificates.length === stored.certificate_count &&
          lastKey(certificates) === currentKey &&
          certificates.every(
            (c) => BigInt(c.slot) <= BigInt(stored.through_slot),
          )
        )
          return certificates;
      }
      const history = await this.source.read(address);
      if (
        history.network !== network ||
        lastKey(history.certificates) !== currentKey
      )
        return null;
      await this.db.transaction(async (manager) => {
        // Serialize replacement, including the complete receipt, across API instances.
        await manager.query(
          `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,
          [`voter-history:${network}:${address}`],
        );
        await manager.query(
          'DELETE FROM voter_chain_history WHERE network=$1 AND stake_address=$2',
          [network, address],
        );
        await manager.query(
          `INSERT INTO voter_chain_history(network,stake_address,block_hash,through_slot,current_key,certificate_count,complete)
          VALUES($1,$2,$3,$4,$5,$6,true)`,
          [
            network,
            address,
            history.block_hash,
            history.slot,
            currentKey,
            history.certificates.length,
          ],
        );
        await manager.query(
          `INSERT INTO voter_chain_certificate(network,stake_address,tx_hash,cert_index,tx_index,slot,epoch,timestamp,event_type,drep_id,chain_id)
          SELECT $1,$2,x.tx_hash,x.cert_index,x.tx_index,x.slot::bigint,x.epoch,x.timestamp::timestamptz,x.event_type,x.drep_id,x.chain_id
          FROM jsonb_to_recordset($3::jsonb) AS x(tx_hash text,cert_index integer,tx_index integer,slot text,epoch integer,
            timestamp text,event_type text,drep_id text,chain_id text)`,
          [network, address, JSON.stringify(history.certificates)],
        );
      });
      return history.certificates;
    } catch {
      // Neither SQL errors (connection URLs) nor provider payloads belong in logs.
      logger.warn(
        'Complete voter history unavailable; retaining unknown coverage',
      );
      return null;
    }
  }
}
