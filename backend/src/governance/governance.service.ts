import { compareDrepMatches, matchForDrep } from './drep-match';
import type { DrepMatches } from './drep-match.contract';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { loadTimelineFigures } from './timeline-figures';
import { ServiceUnavailableException } from '@nestjs/common';
import { loadDRepTimeline } from './drep-timeline';
import { GatewayDRepTimeline } from './gateway-drep-timeline';
import { GatewayActions } from './gateway-actions';
import { cachedChainEpoch } from './profile-metrics';
import { timelineCoverageNetwork } from './timeline-coverage';
import type { TimelineOptions } from '../common/drep-timeline.types';
import { getDRepFreshness } from './drep-freshness';
import {
  loadGatewayDirectoryRows,
  readSearchVotingPower,
} from './drep-directory-gateway';
import { MAX_NUMBERED_PAGE } from './pinned-drep-directory';
import type { SearchFilters } from './gateway-governance-search';
import type { DRepMetadataStatus } from 'src/common/types';
import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Drep } from '../entities/governance/drep.entity';
import { epochCalendar } from '../common/epoch-calendar';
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
  constructor(
    @InjectDataSource('default')
    private governanceDataSource: DataSource,
    private configService: ConfigService,
    private blockfrostService: BlockfrostService,
    @Optional()
    private drepTimeline = new GatewayDRepTimeline(blockfrostService),
    /** Action titles are display enrichment; without the reader a vote keeps its ID. */
    @Optional() private gatewayActions?: GatewayActions,
  ) {}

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
    matches?: DrepMatches,
  ) {
    search = search.trim();
    const byMatch = sort === 'match' && matches !== undefined;
    const sortCol = this.getSortColumn(sort === 'match' ? undefined : sort);
    const sortOrder = String(
      sort === 'match' && !byMatch ? 'DESC' : (order ?? 'DESC'),
    ).toUpperCase();
    const searchSorts: Record<
      string,
      Extract<SearchFilters, { type: 'drep' }>['sort']
    > = {
      votingPowerAda: 'voting_power',
      givenName: 'name',
      liveStakeAda: 'live_stake',
    };
    const gatewaySort = searchSorts[sortCol];
    const searchFilters: Extract<SearchFilters, { type: 'drep' }> = {
      type: 'drep',
      include_retired: includeRetired ? 'true' : 'false',
      ...(onChainStatus === 'active' || onChainStatus === 'inactive'
        ? { drep_status: onChainStatus }
        : {}),
      ...(type === 'has_script' ? { credential: 'script' } : {}),
      ...(gatewaySort && !byMatch
        ? { sort: gatewaySort, order: sortOrder === 'ASC' ? 'asc' : 'desc' }
        : {}),
    };
    const useSearchPage =
      !!search && !!gatewaySort && !campaignStatus && !byMatch;
    const useNumberedPage =
      !byMatch &&
      page <= MAX_NUMBERED_PAGE &&
      !search &&
      !campaignStatus &&
      sortCol === 'votingPowerAda' &&
      sortOrder === 'DESC' &&
      (!onChainStatus ||
        onChainStatus === 'active' ||
        onChainStatus === 'inactive');
    const gateway = await loadGatewayDirectoryRows(
      this.blockfrostService,
      this.governanceDataSource,
      search
        ? {
            q: search,
            filters: searchFilters,
            ...(useSearchPage
              ? { range: { offset: (page - 1) * perPage, size: perPage } }
              : {}),
          }
        : null,
      useNumberedPage
        ? {
            page,
            limit: perPage,
            ...(onChainStatus ? { status: onChainStatus } : {}),
            ...(type === 'has_script' ? { credential: 'script' } : {}),
          }
        : undefined,
    );
    const allDreps = gateway.pagination
      ? gateway.rows
      : gateway.rows.filter(
          (row) =>
            (search ||
              !onChainStatus ||
              row.active === (onChainStatus === 'active')) &&
            (!campaignStatus ||
              row.isClaimed === (campaignStatus === 'claimed')) &&
            (type !== 'has_script' || row.hasScript),
        );
    const { keyForId } = gateway;
    const pinned = gateway.pinnedFreshness;
    const freshness = await getDRepFreshness(this.governanceDataSource);
    const localStakeAvailable = !pinned || !!freshness.updatedAt;
    if (!localStakeAvailable && sortCol === 'liveStakeAda')
      throw new ServiceUnavailableException('Live stake is unavailable.');

    const delegatorSql =
      'SELECT drep_id, stake_address, amount_lovelace, updated_at FROM drep_delegators';
    const localIds = gateway.localIds;
    let delegatorsQuery: DelegatorRow[] = [];
    if (localStakeAvailable && localIds?.length) {
      delegatorsQuery = await this.governanceDataSource.query<DelegatorRow[]>(
        `${delegatorSql} WHERE drep_id=ANY($1::text[])`,
        [localIds],
      );
    } else if (localStakeAvailable && !localIds) {
      delegatorsQuery =
        await this.governanceDataSource.query<DelegatorRow[]>(delegatorSql);
    }

    // drep_id -> (stake_address -> currently delegated lovelace)
    const delegatorsMap = new Map<string, Map<string, DelegatedAmount>>();

    for (const row of delegatorsQuery) {
      const key = keyForId(row.drep_id);
      if (!delegatorsMap.has(key)) delegatorsMap.set(key, new Map());
      const addresses = delegatorsMap.get(key);
      const updatedAt = new Date(row.updated_at ?? 0).getTime() || 0;
      const seen = addresses.get(row.stake_address);
      if (!seen || updatedAt > seen.updatedAt) {
        addresses.set(row.stake_address, {
          amount: row.amount_lovelace,
          updatedAt,
        });
      }
    }

    // 3. In-memory Aggregation & Consolidation
    const groups = new Map<string, Drep[]>();

    for (const drep of allDreps) {
      const suffix =
        pinned || search ? keyForId(drep.drepId) : drepAliasKey(drep);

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
          (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0),
      );
      const primary = group[0];

      const uniqueDelegators = new Map<string, DelegatedAmount>();

      for (const member of group) {
        const memberDelegators = delegatorsMap.get(keyForId(member.drepId));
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

      const indexed = gateway.hasIndexedDRep(primary.drepId);
      const hasDelegatorData =
        localStakeAvailable && (indexed || uniqueDelegators.size > 0);
      const localDelegatorCount = hasDelegatorData
        ? uniqueDelegators.size
        : null;
      return {
        drep: {
          ...primary,
          delegationVoteCount: pinned
            ? primary.delegationVoteCount
            : localDelegatorCount,
          governanceVoteCount:
            group.find((m) => m.governanceVoteCount != null)
              ?.governanceVoteCount ?? null,
        },
        liveStakeAda: hasDelegatorData
          ? sumLovelaceAsAda(
              Array.from(uniqueDelegators.values(), ({ amount }) => amount),
            )
          : null,
      };
    });

    const scores =
      matches &&
      new Map(
        consolidatedDReps.map(({ drep }) => [
          drep.drepId,
          matchForDrep(matches, drep.drepId, snapshotDrepAlias(drep.drepId)),
        ]),
      );
    // Numbered gateway pages already have their order and count.
    if (!gateway.pagination && !(search && gatewaySort && !byMatch))
      consolidatedDReps.sort((a, b) =>
        byMatch
          ? compareDrepMatches(
              a.drep.drepId,
              b.drep.drepId,
              scores?.get(a.drep.drepId) ?? null,
              scores?.get(b.drep.drepId) ?? null,
              sortOrder,
            )
          : this.compareDirectoryRows(a, b, sortCol, sortOrder),
      );

    // 5. Paginate
    const total =
      (useSearchPage ? gateway.searchTotal : undefined) ??
      consolidatedDReps.length;
    const paginated =
      gateway.pagination || useSearchPage
        ? consolidatedDReps
        : consolidatedDReps.slice((page - 1) * perPage, page * perPage);

    const [chainEpoch, searchPower] = await Promise.all([
      pinned?.chainEpoch ?? this.getChainEpoch(),
      search
        ? readSearchVotingPower(
            this.blockfrostService,
            paginated.map(({ drep }) => drep),
          )
        : [],
    ]);
    // Local stake must not inherit a newer gateway timestamp.
    const updatedAt = !localStakeAvailable
      ? pinned.updatedAt
      : pinned && freshness.updatedAt && pinned.updatedAt < freshness.updatedAt
        ? pinned.updatedAt
        : freshness.updatedAt;
    return {
      updatedAt,
      // Only the native route attests to the voting-power epoch across pages.
      epoch: pinned?.epoch ?? null,
      chainEpoch,
      data: paginated.map(({ drep, liveStakeAda }, i) => {
        const hit = gateway.hits.get(drep.drepId);
        if (hit) drep.votingPowerAda = searchPower[i];
        return {
          ...this.formatDRepForAPI(drep, liveStakeAda),
          ...(hit
            ? {
                givenName: hit.title,
                given_name: hit.title,
                metadataStatus:
                  hit.metadata_status === 'available'
                    ? ('loaded' as const)
                    : ('unavailable' as const),
              }
            : {}),
          ...(scores ? { match: scores.get(drep.drepId) ?? null } : {}),
        };
      }),
      pagination: gateway.pagination ?? {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage),
      },
    };
  }

  async getDRepTimeline(voterId: string, options: TimelineOptions = {}) {
    const calendar = epochCalendar(this.configService);
    // Site timestamps can be placed without the gateway or its indexed tip.
    const epoch =
      options?.sources === 'site'
        ? Math.max(0, Math.floor((Date.now() - calendar[0]) / calendar[1]))
        : await this.gatewayEpoch();
    return loadDRepTimeline(
      this.governanceDataSource,
      {
        chain: this.blockfrostService,
        timeline: this.drepTimeline,
        actions: this.gatewayActions,
      },
      voterId,
      epoch,
      calendar,
      options,
    );
  }

  async getDRepTimelineFigures(voterId: string) {
    return loadTimelineFigures(
      this.blockfrostService,
      timelineCoverageNetwork() ?? 'unknown',
      voterId,
      await this.gatewayEpoch(),
    );
  }

  private async gatewayEpoch(): Promise<number> {
    const epoch = await cachedChainEpoch(this.blockfrostService);
    if (epoch === null)
      throw new ServiceUnavailableException('Chain epoch is unavailable');
    return epoch;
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

  private compareDirectoryRows(
    rowA: { drep: Drep; liveStakeAda: number | null },
    rowB: { drep: Drep; liveStakeAda: number | null },
    sortCol: string,
    sortOrder: string,
  ): number {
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

    // New gateway credentials might not yet have locally indexed figures.
    if (valA === null && valB === null) return 0;
    if (valA === null) return 1;
    if (valB === null) return -1;
    if (valA < valB) return sortOrder === 'ASC' ? -1 : 1;
    if (valA > valB) return sortOrder === 'ASC' ? 1 : -1;
    return 0;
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
  private cipValue(v: unknown): string | null {
    if (v !== null && typeof v === 'object' && '@value' in v) {
      return typeof v['@value'] === 'string' ? v['@value'] : null;
    }
    if (typeof v !== 'string') return null;
    if (v.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(v) as Record<string, unknown>;
        const name = parsed['@value'] ?? parsed.givenName;
        if (name === undefined) return v;
        return typeof name === 'string' ? name : null;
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

  /** Public provenance must use the observed gateway tip, never a clock estimate. */
  getChainEpoch(): Promise<number | null> {
    return cachedChainEpoch(this.blockfrostService);
  }
}
