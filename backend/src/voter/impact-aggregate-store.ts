import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import type { ImpactAggregates } from 'src/common/voter-impact.types';
import { ChainHistorySource } from './chain-history-source';
import { currentImpactKey, eventKey } from './voter-impact';
import {
  aggregateImpact,
  impactSnapshotSchema,
  unavailableAggregates,
  type ImpactSnapshot,
} from './impact-aggregates';
export const STORED_IMPACT_SQL = `SELECT h.snapshot,h.vote_count,h.current_key,
  COALESCE(jsonb_agg(jsonb_build_object('action',v.action,'drep_id',v.drep_id,'chain_id',v.chain_id,
    'tx_hash',v.tx_hash,'index',v.vote_index,'tx_index',v.tx_index,'slot',v.slot::text,'epoch',v.epoch,
    'timestamp',v.timestamp,'vote',v.vote) ORDER BY v.slot,v.tx_index,v.vote_index)
    FILTER(WHERE v.tx_hash IS NOT NULL),'[]'::jsonb) AS votes
  FROM voter_impact_history h LEFT JOIN voter_impact_vote v USING(network,stake_address)
  WHERE h.network=$1 AND h.stake_address=$2 AND h.checked_at>clock_timestamp()-interval '60 seconds'
    AND h.checked_at<=clock_timestamp() GROUP BY h.network,h.stake_address`;
interface Stored {
  snapshot: Omit<ImpactSnapshot, 'votes'>;
  votes: unknown;
  vote_count: number;
  current_key: string | null;
}
function snapshotCurrent(snapshot: ImpactSnapshot) {
  const last = snapshot.certificates.at(-1);
  return last?.event_type === 'delegation'
    ? eventKey({ drep_id: last.drep_id, chain_id: last.chain_id })
    : null;
}
@Injectable()
export class ImpactAggregateStore {
  private readonly active = new Map<string, Promise<ImpactSnapshot | null>>();
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly source: ChainHistorySource,
  ) {}
  async load(
    address: string,
    current: CurrentDelegation,
    filter?: string,
  ): Promise<ImpactAggregates> {
    const network = this.source.impactNetwork();
    if (!network || current.source !== 'blockfrost')
      return unavailableAggregates('historical_votes_unavailable');
    const key = `${network}:${address}:${currentImpactKey(current) ?? 'none'}`;
    let pending = this.active.get(key);
    if (pending === undefined) {
      if (this.active.size >= 8)
        return unavailableAggregates('historical_votes_unavailable');
      pending = this.read(address, current, network).finally(() =>
        this.active.delete(key),
      );
      this.active.set(key, pending);
    }
    const snapshot = await pending;
    return snapshot
      ? aggregateImpact(snapshot, filter)
      : unavailableAggregates('historical_votes_unavailable');
  }
  private async read(
    address: string,
    current: CurrentDelegation,
    network: ImpactSnapshot['network'],
  ): Promise<ImpactSnapshot | null> {
    try {
      const currentKey = currentImpactKey(current);
      const [stored] = await this.db.query<Stored[]>(STORED_IMPACT_SQL, [
        network,
        address,
      ]);
      if (stored && stored.current_key === currentKey) {
        const snapshot = impactSnapshotSchema.parse({
          ...stored.snapshot,
          votes: stored.votes,
        });
        if (
          snapshot.network === network &&
          snapshot.votes.length === stored.vote_count &&
          snapshotCurrent(snapshot) === currentKey
        )
          return snapshot;
      }
      const snapshot = impactSnapshotSchema.parse(
        await this.source.readImpact(address),
      );
      if (
        snapshot.network !== network ||
        snapshotCurrent(snapshot) !== currentKey
      )
        return null;
      await this.db.transaction(async (manager) => {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
          [`voter-impact:${network}:${address}`],
        );
        await manager.query(
          'DELETE FROM voter_impact_history WHERE network=$1 AND stake_address=$2',
          [network, address],
        );
        const { votes, ...payload } = snapshot;
        await manager.query(
          'INSERT INTO voter_impact_history(network,stake_address,snapshot,current_key,vote_count) VALUES($1,$2,$3::jsonb,$4,$5)',
          [network, address, JSON.stringify(payload), currentKey, votes.length],
        );
        await manager.query(
          `INSERT INTO voter_impact_vote(network,stake_address,tx_hash,vote_index,action,drep_id,chain_id,tx_index,slot,epoch,timestamp,vote)
          SELECT $1,$2,x.tx_hash,x.index,x.action,x.drep_id,x.chain_id,x.tx_index,x.slot::bigint,x.epoch,x.timestamp::timestamptz,x.vote
          FROM jsonb_to_recordset($3::jsonb) AS x(tx_hash text,index integer,action text,drep_id text,chain_id text,tx_index integer,slot text,epoch integer,timestamp text,vote text)`,
          [network, address, JSON.stringify(votes)],
        );
        // Only lifecycle fields of exact tx/index matches; no proposal creation or latest-vote rewrite.
        await manager.query(
          `UPDATE proposals p SET ratified_epoch=COALESCE(p.ratified_epoch,x.ratified),enacted_epoch=COALESCE(p.enacted_epoch,x.enacted),expired_epoch=COALESCE(p.expired_epoch,x.expired),dropped_epoch=COALESCE(p.dropped_epoch,x.dropped)
          FROM jsonb_to_recordset($1::jsonb) AS x(tx_hash text,index integer,ratified integer,enacted integer,expired integer,dropped integer)
          WHERE p.tx_hash=x.tx_hash AND p.cert_index=x.index
            AND ((p.ratified_epoch IS NULL AND x.ratified IS NOT NULL)
              OR (p.enacted_epoch IS NULL AND x.enacted IS NOT NULL)
              OR (p.expired_epoch IS NULL AND x.expired IS NOT NULL)
              OR (p.dropped_epoch IS NULL AND x.dropped IS NOT NULL))`,
          [JSON.stringify(snapshot.actions)],
        );
      });
      return snapshot;
    } catch {
      return null;
    }
  }
}
