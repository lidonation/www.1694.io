import { loadDRepTimeline } from './drep-timeline';
import type { TimelineOptions } from '../common/drep-timeline.types';
import { getDRepFreshness } from './drep-freshness';
import type { DRepMetadataStatus } from 'src/common/types';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { Drep } from '../entities/governance/drep.entity';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import {
  StructuredTimelineResponse,
  TimelineEntry,
  TimelineResponse,
} from 'src/common/types';

import { ConfigService } from '@nestjs/config';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  isVotingOption,
  drepAliasKey,
  LIVE_STAKE_FOR_DREP_SQL,
  sumLovelaceAsAda,
} from './drep-stake.util';

/** Raw drep_delegators row as the list query selects it. */
interface DelegatorRow {
  drep_id: string;
  stake_address: string;
  amount_lovelace: string;
  updated_at: Date | string | null;
}

/** A delegator's current lovelace and when the sync last wrote it. */
interface DelegatedAmount {
  amount: string;
  updatedAt: number;
}

@Injectable()
export class GovernanceService {
  private currentEpochCached: number | null = null;
  private lastEpochFetchTime: number = 0;
  private epochRetryAt = 0;
  private epochInFlight?: Promise<number | null>;
  private readonly PUBLIC_EPOCH_CACHE_MS = 60_000;
  private readonly CACHE_DURATION = 3600000; // 1 hour
  private readonly EPOCH_ANCHOR_MS: number;
  private readonly EPOCH_DURATION_MS = 432000000; // 5 days

  constructor(
    @InjectDataSource('default')
    private governanceDataSource: DataSource,
    private configService: ConfigService,
    private blockfrostService: BlockfrostService,
  ) {
    this.EPOCH_ANCHOR_MS = Number(
      this.configService.get<string>(
        'CARDANO_EPOCH_ANCHOR_MS',
        '1506203091000',
      ),
    );
  }

  async getAllDReps(
    search: string = '',
    page: number = 1,
    perPage: number = 24,
    sort?: string,
    // Any case; the web app sends lower-case `asc` / `desc`.
    order: string = 'DESC',
    onChainStatus?: 'active' | 'inactive',
    campaignStatus?: 'claimed' | 'unclaimed',
    includeRetired: boolean = false,
    type?: 'has_script',
  ) {
    // 1. Build base query for DReps
    const queryBuilder = this.governanceDataSource
      .getRepository(Drep)
      .createQueryBuilder('drep');

    if (search) {
      // CIP-119 wraps givenName as { "@value": "..." }; prefer the unwrapped
      // value (fall back to a raw scalar). Match by ILIKE-contains OR pg_trgm
      // similarity (`%`, threshold 0.3) for typo tolerance, index-backed by
      // idx_dreps_given_name_trgm.
      const nameExpr = `COALESCE(drep.metadata->'json_metadata'->'body'->'givenName'->>'@value', drep.metadata->'json_metadata'->'body'->>'givenName', '')`;
      queryBuilder.andWhere(
        `(drep.drepId ILIKE :search OR drep.hex ILIKE :search OR ${nameExpr} ILIKE :search OR ${nameExpr} % :q)`,
        { search: `%${search}%`, q: search },
      );
    }

    if (onChainStatus === 'active') {
      queryBuilder.andWhere('drep.active = true');
    } else if (onChainStatus === 'inactive') {
      queryBuilder.andWhere('drep.active = false');
    }

    if (campaignStatus === 'claimed') {
      queryBuilder.andWhere('drep.isClaimed = true');
    } else if (campaignStatus === 'unclaimed') {
      queryBuilder.andWhere('drep.isClaimed = false');
    }

    // if (!includeRetired) {
    //   queryBuilder.andWhere('drep.retired = false');
    // }

    if (type === 'has_script') {
      queryBuilder.andWhere('drep.hasScript = true');
    }

    // Fetch all matching DReps (dataset is small ~2k, so this is efficient)
    const allDreps = await queryBuilder.getMany();

    // 2. Fetch raw data for accurate deduplication
    const votesQuery = await this.governanceDataSource.query(
      `SELECT voter, proposal_id FROM proposal_votes`,
    );

    const votesMap = new Map<string, Set<string>>();
    for (const row of votesQuery) {
      if (!votesMap.has(row.voter)) votesMap.set(row.voter, new Set());
      votesMap.get(row.voter).add(row.proposal_id);
    }

    const delegatorsQuery: DelegatorRow[] =
      await this.governanceDataSource.query(
        'SELECT drep_id, stake_address, amount_lovelace, updated_at FROM drep_delegators',
      );

    // drep_id -> (stake_address -> currently delegated lovelace)
    const delegatorsMap = new Map<string, Map<string, DelegatedAmount>>();

    for (const row of delegatorsQuery) {
      if (!delegatorsMap.has(row.drep_id))
        delegatorsMap.set(row.drep_id, new Map());
      delegatorsMap.get(row.drep_id).set(row.stake_address, {
        amount: row.amount_lovelace,
        updatedAt: new Date(row.updated_at ?? 0).getTime() || 0,
      });
    }

    // 3. In-memory Aggregation & Consolidation
    const groups = new Map<string, Drep[]>();

    for (const drep of allDreps) {
      const suffix = drepAliasKey(drep);

      if (!groups.has(suffix)) {
        groups.set(suffix, []);
      }
      groups.get(suffix).push(drep);
    }

    const consolidatedDReps = Array.from(groups.values()).map((group) => {
      // Sort group to find primary
      group.sort(
        (a, b) =>
          b.hex.length - a.hex.length ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      );
      const primary = group[0];

      const uniqueDelegators = new Map<string, DelegatedAmount>();
      const uniqueVotes = new Set<string>();

      for (const member of group) {
        // Merge Votes
        const memberVotes = votesMap.get(member.drepId);
        if (memberVotes) {
          for (const vote of memberVotes) uniqueVotes.add(vote);
        }

        // Merge Delegators
        const memberDelegators = delegatorsMap.get(member.drepId);
        if (memberDelegators) {
          // Same rule as LIVE_STAKE_FOR_DREP_SQL: an address listed under two
          // aliases counts once, at its most recently synced amount.
          for (const [address, entry] of memberDelegators) {
            const seen = uniqueDelegators.get(address);
            if (!seen || entry.updatedAt > seen.updatedAt)
              uniqueDelegators.set(address, entry);
          }
        }
      }

      // Create virtual consolidated entity
      const consolidated = { ...primary };
      consolidated.delegationVoteCount = uniqueDelegators.size;
      consolidated.governanceVoteCount = uniqueVotes.size;
      consolidated.votingPowerAda = primary.votingPowerAda;

      // Live stake is what delegators hold right now; voting power is the
      // epoch snapshot. They differ, so never report one as the other.
      return {
        drep: consolidated,
        liveStakeAda: sumLovelaceAsAda(
          Array.from(uniqueDelegators.values(), ({ amount }) => amount),
        ),
      };
    });

    // 4. Sort
    const sortCol = this.getSortColumn(sort);
    const sortOrder = String(order ?? 'DESC').toUpperCase();
    consolidatedDReps.sort((rowA, rowB) => {
      const a = rowA.drep;
      const b = rowB.drep;
      let valA: any, valB: any;

      if (sortCol === 'delegationVoteCount') {
        valA = a.delegationVoteCount;
        valB = b.delegationVoteCount;
      } else if (sortCol === 'governanceVoteCount') {
        valA = a.governanceVoteCount;
        valB = b.governanceVoteCount;
      } else if (sortCol === 'liveStakeAda') {
        valA = rowA.liveStakeAda;
        valB = rowB.liveStakeAda;
      } else if (sortCol === 'votingPowerAda') {
        valA = parseFloat(a.votingPowerAda || '0');
        valB = parseFloat(b.votingPowerAda || '0');
      } else if (sortCol === 'givenName') {
        valA = (
          this.cipValue(a.metadata?.json_metadata?.body?.givenName) || ''
        ).toLowerCase();
        valB = (
          this.cipValue(b.metadata?.json_metadata?.body?.givenName) || ''
        ).toLowerCase();
      } else {
        valA = (a as any)[sortCol];
        valB = (b as any)[sortCol];
      }

      if (valA < valB) return sortOrder === 'ASC' ? -1 : 1;
      if (valA > valB) return sortOrder === 'ASC' ? 1 : -1;
      return 0;
    });

    // 5. Paginate
    const total = consolidatedDReps.length;
    const paginated = consolidatedDReps.slice(
      (page - 1) * perPage,
      page * perPage,
    );

    const [freshness, chainEpoch] = await Promise.all([
      getDRepFreshness(this.governanceDataSource),
      this.getCurrentEpoch(false),
    ]);
    return {
      ...freshness,
      chainEpoch,
      data: paginated.map(({ drep, liveStakeAda }) =>
        this.formatDRepForAPI(drep, liveStakeAda),
      ),
      pagination: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }

  async getDRepTimeline(voterId: string, options: TimelineOptions = {}) {
    return loadDRepTimeline(
      this.governanceDataSource,
      this.blockfrostService,
      voterId,
      await this.getCurrentEpoch(),
      this.EPOCH_ANCHOR_MS,
      options,
    );
  }

  private getEpochNo(timestamp: number): number {
    return Math.floor(
      (timestamp - this.EPOCH_ANCHOR_MS) / this.EPOCH_DURATION_MS,
    );
  }

  // Absolute Epoch Boundary Helpers
  private getEpochStartTime(epoch: number): string | null {
    try {
      return new Date(
        this.EPOCH_ANCHOR_MS + epoch * this.EPOCH_DURATION_MS,
      ).toISOString();
    } catch (e) {
      return null;
    }
  }

  private getEpochEndTime(epoch: number): string | null {
    try {
      return new Date(
        this.EPOCH_ANCHOR_MS + (epoch + 1) * this.EPOCH_DURATION_MS,
      ).toISOString();
    } catch (e) {
      return null;
    }
  }

  async getDRepStats(voterId: string) {
    const drep = await this.governanceDataSource.getRepository(Drep).findOne({
      where: { drepId: voterId },
    });

    if (!drep) {
      return null;
    }

    return {
      votingPower: parseFloat(drep.votingPowerAda),
      liveStake: await this.getLiveStakeAda(drep.drepId, drep.hex),
      delegatorsCount: drep.delegationVoteCount,
      governanceVotesCount: drep.governanceVoteCount,
      isActive: drep.active,
      isRetired: drep.retired,
      isClaimed: drep.isClaimed,
    };
  }

  async getSingleDRep(voterId: string) {
    const drep = await this.governanceDataSource.getRepository(Drep).findOne({
      where: { drepId: voterId },
    });

    return drep
      ? this.formatDRepForAPI(
          drep,
          await this.getLiveStakeAda(drep.drepId, drep.hex),
        )
      : null;
  }

  /** Live stake in ada for one DRep (see LIVE_STAKE_FOR_DREP_SQL). */
  async getLiveStakeAda(drepId: string, hex: string | null): Promise<number> {
    const rows = await this.governanceDataSource.query(
      LIVE_STAKE_FOR_DREP_SQL,
      [drepId, hex ?? ''],
    );
    return sumLovelaceAsAda([rows?.[0]?.live_stake_lovelace]);
  }

  private getSortColumn(sort?: string): string {
    // The web app sends snake_case keys (voting_power-desc); keep camelCase too.
    const sortMap = {
      votingPower: 'votingPowerAda',
      voting_power: 'votingPowerAda',
      liveStake: 'liveStakeAda',
      live_stake: 'liveStakeAda',
      delegators: 'delegationVoteCount',
      delegation_vote_count: 'delegationVoteCount',
      votes: 'governanceVoteCount',
      governance_vote_count: 'governanceVoteCount',
      name: 'givenName',
      updated: 'updatedAt',
    };

    return sortMap[sort] || 'votingPowerAda';
  }

  // CIP-119 wraps scalar body fields as { "@value": "..." }. Unwrap objects, and
  // tolerate values stored as a (possibly doubly-encoded) JSON string, so the
  // name renders as text instead of "[object Object]".
  private cipValue(v: any): string | null {
    if (v == null) return null;
    if (typeof v === 'object') return v['@value'] ?? null;
    if (typeof v === 'string' && v.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(v);
        return parsed['@value'] ?? parsed.givenName ?? v;
      } catch {
        return v;
      }
    }
    return v;
  }

  private formatDRepForAPI(drep: Drep, liveStakeAda: number | null = null) {
    const givenName = this.cipValue(
      drep.metadata?.json_metadata?.body?.givenName,
    );
    return {
      drepId: drep.drepId,
      view: drep.drepId,
      chainId: drep.hex,
      cip129Id: drep.drepId,
      hasScript: drep.hasScript,
      type: isVotingOption(drep.drepId)
        ? 'voting_option'
        : drep.hasScript
          ? 'scripted'
          : 'drep',
      active: drep.active,
      retired: drep.retired,
      votingPower: drep.votingPowerAda ? parseFloat(drep.votingPowerAda) : 0,
      voting_power: drep.votingPowerAda ? parseFloat(drep.votingPowerAda) : 0,
      liveStake: liveStakeAda,
      live_stake: liveStakeAda,
      delegatorsCount: drep.delegationVoteCount,
      delegation_vote_count: drep.delegationVoteCount,
      votesCount: drep.governanceVoteCount,
      governance_vote_count: drep.governanceVoteCount,
      metadata: drep.metadata,
      givenName: givenName,
      given_name: givenName,
      imageUrl: drep.metadata?.json_metadata?.body?.image?.contentUrl || null,
      metadataUrl: drep.metadata?.url || null,
      metadataStatus: this.getMetadataStatus(drep),
      paymentAddress:
        drep.metadata?.json_metadata?.body?.paymentAddress || null,
      objectives: drep.metadata?.json_metadata?.body?.objectives || null,
      motivations: drep.metadata?.json_metadata?.body?.motivations || null,
      qualifications:
        drep.metadata?.json_metadata?.body?.qualifications || null,
      references: drep.metadata?.json_metadata?.body?.references || null,
      isClaimed: drep.isClaimed,
      voltaireDrepId: drep.voltaireDrepId,
      updatedAt: drep.updatedAt,
      format: drep.hex.length === 58 ? 'cip129' : 'legacy',
    };
  }

  private getMetadataStatus(drep: Drep): DRepMetadataStatus {
    if (isVotingOption(drep.drepId) || !drep.metadata?.url) return 'none';
    const content: unknown = drep.metadata.json_metadata;
    return !drep.metadata.error &&
      content !== null &&
      typeof content === 'object' &&
      !Array.isArray(content)
      ? 'loaded'
      : 'unavailable';
  }

  private mapFilterValuesToEventTypes(
    filterValues: string[] | string,
  ): string[] {
    const mapping = {
      voting_activity: 'vote',
      delegation: 'delegation',
      registration: 'registration',
      retirement: 'retirement',
      proposal: 'proposal',
    };

    const values = Array.isArray(filterValues) ? filterValues : [filterValues];

    return values
      .map((filter) => mapping[filter] || filter)
      .filter((type) =>
        [
          'vote',
          'delegation',
          'undelegation',
          'registration',
          'retirement',
          'proposal',
        ].includes(type),
      );
  }

  private async getEpochEventsInRange(
    startTime: Date,
    endTime: Date,
  ): Promise<any[]> {
    const epochEvents = [];
    const startEpoch = Math.floor(
      (startTime.getTime() - this.EPOCH_ANCHOR_MS) / this.EPOCH_DURATION_MS,
    );
    const endEpoch = Math.floor(
      (endTime.getTime() - this.EPOCH_ANCHOR_MS) / this.EPOCH_DURATION_MS,
    );

    for (let epoch = Math.max(startEpoch, 0); epoch <= endEpoch; epoch++) {
      const epochStartTime =
        this.EPOCH_ANCHOR_MS + epoch * this.EPOCH_DURATION_MS;
      if (
        epochStartTime >= startTime.getTime() &&
        epochStartTime < endTime.getTime()
      ) {
        epochEvents.push({
          id: `epoch-${epoch}`,
          type: 'epoch',
          timestamp: new Date(epochStartTime),
          no: epoch,
          epochNo: epoch,
          start_time: new Date(epochStartTime).toISOString(),
          end_time: new Date(
            epochStartTime + this.EPOCH_DURATION_MS,
          ).toISOString(),
        });
      }
    }

    return epochEvents;
  }

  private formatTimelineEventForAPI(
    event: DrepTimelineEvent,
    stakePowerMap?: Map<string, string>,
  ) {
    // Map database event types to frontend expected types
    const typeMapping = {
      vote: 'voting_activity',
      delegation: 'delegation',
      registration: 'registration',
      retirement: 'retirement',
      proposal: 'proposal',
    };

    const mappedType = typeMapping[event.eventType] || event.eventType;

    return {
      id: event.id,
      eventType: event.eventType,
      type: mappedType,
      timestamp:
        event.timestamp instanceof Date
          ? event.timestamp.toISOString()
          : event.timestamp,
      epoch: event.epoch,
      epochNo: event.epoch,
      slot: event.slot,
      txHash: event.txHash,
      blockHash: event.blockHash,
      drepId: event.drepId,
      metadata: event.metadata,
      payload: event.metadata,
      ...(mappedType === 'delegation' && event.metadata
        ? {
            stake_address: event.stakeAddress || event.metadata.stake_address,
            current_drep: event.metadata.current_drep,
            previous_drep: event.previousDrep || event.metadata.previous_drep,
            total_stake:
              event.metadata.total_stake ||
              stakePowerMap?.get(
                event.stakeAddress || event.metadata.stake_address,
              ) ||
              '0',
            added_power: event.metadata.added_power ?? true,
            delegation_epoch: event.epoch,
            tx_hash: event.txHash,
          }
        : {}),
      ...(mappedType === 'voting_activity' && event.metadata
        ? {
            vote: event.metadata.vote
              ? event.metadata.vote.charAt(0).toUpperCase() +
                event.metadata.vote.slice(1).toLowerCase()
              : null,
            gov_action_proposal_id: event.metadata.gov_action_proposal_id,
            txHash: event.metadata.proposal_tx_hash || event.txHash,
            govActionHash:
              event.metadata.govActionHash ||
              event.metadata.proposal_anchor_hash,
            time_voted:
              event.timestamp instanceof Date
                ? event.timestamp.toISOString()
                : event.timestamp,
            voting_epoch: event.epoch,
            url: event.metadata.url,
            vote_rationale: event.metadata.vote_rationale,
          }
        : {}),
      ...(mappedType === 'undelegation' && event.metadata
        ? {
            stake_address: event.metadata.stake_address,
            current_drep:
              event.metadata.target_drep || event.metadata.current_drep,
            previous_drep: event.drepId,
            total_stake:
              event.metadata.total_stake ||
              stakePowerMap?.get(event.metadata.stake_address) ||
              '0',
            added_power: false,
            delegation_epoch: event.epoch,
            tx_hash: event.txHash,
          }
        : {}),
    };
  }

  private async getCurrentEpoch(): Promise<number>;
  private async getCurrentEpoch(allowEstimate: false): Promise<number | null>;
  private async getCurrentEpoch(allowEstimate = true): Promise<number | null> {
    const now = Date.now();
    if (
      this.currentEpochCached !== null &&
      now - this.lastEpochFetchTime <
        (allowEstimate ? this.CACHE_DURATION : this.PUBLIC_EPOCH_CACHE_MS)
    ) {
      return this.currentEpochCached;
    }

    if (now < this.epochRetryAt)
      return allowEstimate ? this.getEpochNo(now) : null;

    if (this.epochInFlight === undefined) {
      this.epochInFlight = this.fetchCurrentEpoch().finally(() => {
        this.epochInFlight = undefined;
      });
    }
    const epoch = await this.epochInFlight;
    if (epoch !== null) return epoch;
    return allowEstimate ? this.getEpochNo(now) : null;
  }

  private async fetchCurrentEpoch(): Promise<number | null> {
    try {
      const latestBlock = await this.blockfrostService.getLatestBlock();
      if (
        typeof latestBlock?.epoch === 'number' &&
        Number.isSafeInteger(latestBlock.epoch) &&
        latestBlock.epoch >= 0
      ) {
        this.currentEpochCached = latestBlock.epoch;
        this.lastEpochFetchTime = Date.now();
        return this.currentEpochCached;
      }
    } catch {
      // Provider failures remain unknown; public traffic must not amplify retries.
    }
    this.epochRetryAt = Date.now() + this.PUBLIC_EPOCH_CACHE_MS;
    return null;
  }
}
