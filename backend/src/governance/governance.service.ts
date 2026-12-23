import { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { liveStakeFor, loadLiveStake } from './gateway-live-stake';
import { lovelaceAsAdaOrNull } from './drep-stake.util';
import { compareDrepMatches, matchForDrep } from './drep-match';
import type { DrepMatches } from './drep-match.contract';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { loadTimelineFigures } from './timeline-figures';
import {
  Inject,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { loadDRepTimeline } from './drep-timeline';
import { GatewayDRepTimeline } from './gateway-drep-timeline';
import { GatewayDRepDelegations } from './gateway-drep-delegations';
import { GatewayActions } from './gateway-actions';
import { cachedChainEpoch } from './profile-metrics';
import { timelineCoverageNetwork } from './timeline-coverage';
import type { TimelineOptions } from '../common/drep-timeline.types';
import {
  DIRECTORY_NEEDS_SEARCH,
  loadGatewayDirectoryRows,
  readSearchVotingPower,
} from './drep-directory-gateway';
import { MAX_NUMBERED_PAGE } from './gateway-numbered-page';
import type { DRepSearchHit, SearchFilters } from './gateway-governance-search';
import type { DRepMetadataStatus } from 'src/common/types';
import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Drep } from '../entities/governance/drep.entity';
import { epochCalendar } from '../common/epoch-calendar';
import { ConfigService } from '@nestjs/config';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { isVotingOption } from './drep-stake.util';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import {
  gatewayDrepProfile,
  publicGatewayMetadata,
  resolveDrepMetadata,
  unloadedDrepMetadata,
  type ResolvedMetadata,
} from '../drep/gateway-drep-profile';
import { DrepNameIndex } from './drep-name-index';

@Injectable()
export class GovernanceService {
  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @InjectDataSource('default')
    private governanceDataSource: DataSource,
    private configService: ConfigService,
    private blockfrostService: BlockfrostService,
    @Optional()
    private drepTimeline = new GatewayDRepTimeline(blockfrostService),
    /** Action titles are display enrichment; without the reader a vote keeps its ID. */
    @Optional() private gatewayActions?: GatewayActions,
    @Optional()
    private drepDelegations = new GatewayDRepDelegations(blockfrostService),
    @Optional() private budgetBallots?: BudgetBallotActivityReader,
    /** Reads documents the gateway could not verify; without it such rows stay unnamed. */
    @Optional() private anchors?: MetadataFetcher,
    @Optional()
    private drepNames = new DrepGatewayReads(blockfrostService),
    @Optional() private nameIndex?: DrepNameIndex,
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
    const byLiveStake = sortCol === 'liveStakeAda';
    if (
      !search &&
      (byMatch ||
        !!campaignStatus ||
        (!byLiveStake &&
          (sortCol !== 'votingPowerAda' || sortOrder !== 'DESC')))
    )
      throw new BadRequestException(DIRECTORY_NEEDS_SEARCH);
    const livePromise = byLiveStake
      ? Promise.resolve(null)
      : loadLiveStake(this.blockfrostService);
    const gateway = await loadGatewayDirectoryRows(
      this.blockfrostService,
      this.governanceDataSource,
      search
        ? {
            search: {
              q: search,
              filters: searchFilters,
              ...(useSearchPage
                ? { range: { offset: (page - 1) * perPage, size: perPage } }
                : {}),
            },
          }
        : {
            page: {
              // Any page past the gateway's limit is past the end of the list.
              page: Math.min(page, MAX_NUMBERED_PAGE),
              limit: perPage,
              registration: includeRetired
                ? 'registered_or_retired'
                : 'registered',
              ...(byLiveStake
                ? {
                    sort: 'live_stake',
                    order: sortOrder === 'ASC' ? 'asc' : 'desc',
                  }
                : {}),
              ...(onChainStatus ? { status: onChainStatus } : {}),
              ...(type === 'has_script' ? { credential: 'script' } : {}),
            },
          },
      search ? this.nameIndex?.search(search, searchFilters) : undefined,
    );
    const allDreps = gateway.pagination
      ? gateway.rows
      : gateway.rows.filter(
          (row) =>
            (!campaignStatus ||
              row.isClaimed === (campaignStatus === 'claimed')) &&
            (type !== 'has_script' || row.hasScript),
        );
    const { keyForId } = gateway;
    const pinned = gateway.pinnedFreshness;
    const groups = new Map<string, Drep[]>();

    for (const drep of allDreps) {
      const suffix = keyForId(drep.drepId);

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

      return {
        drep: {
          ...primary,
          delegationVoteCount: pinned ? primary.delegationVoteCount : null,
          governanceVoteCount:
            group.find((m) => m.governanceVoteCount != null)
              ?.governanceVoteCount ?? null,
        },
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

    const [chainEpoch, searchPower, live, resolved] = await Promise.all([
      pinned?.chainEpoch ?? this.getChainEpoch(),
      search
        ? readSearchVotingPower(
            this.blockfrostService,
            paginated.map(({ drep }) => drep),
          )
        : [],
      livePromise,
      Promise.all(
        paginated.map(({ drep }) =>
          this.resolveMetadata(drep, gateway.hits.get(drep.drepId)),
        ),
      ),
    ]);
    return {
      updatedAt: pinned?.updatedAt ?? null,
      ...(pinned?.gatewayStale ? { gatewayStale: true } : {}),
      // Only the native route attests to the voting-power epoch across pages.
      epoch: pinned?.epoch ?? null,
      chainEpoch,
      data: paginated.map(({ drep }, i) => {
        const hit = gateway.hits.get(drep.drepId);
        const found = resolved[i];
        const name = found?.unverifiedName;
        if (found?.metadata.status === 'loaded')
          drep.metadata = publicGatewayMetadata(found.metadata);
        const published =
          found?.metadata.status !== 'none' &&
          found?.metadata.status !== 'missing';
        if (hit) drep.votingPowerAda = searchPower[i];
        const stake = byLiveStake
          ? (hit?.live_stake ?? gateway.liveStake.get(drep.drepId) ?? null)
          : liveStakeFor(live, drep.drepId);
        return {
          ...this.formatDRepForAPI(drep, lovelaceAsAdaOrNull(stake?.lovelace)),
          ...(stake ? { live_stake_as_of: stake.as_of } : {}),
          ...(hit && found?.metadata.status !== 'loaded'
            ? {
                givenName: hit.title,
                given_name: hit.title,
                metadataStatus:
                  hit.metadata_status === 'available'
                    ? ('loaded' as const)
                    : published
                      ? ('unavailable' as const)
                      : ('none' as const),
              }
            : {}),
          ...(name
            ? {
                givenName: name,
                given_name: name,
                metadataStatus: 'unverified' as const,
              }
            : {}),
          ...(scores ? { match: scores.get(drep.drepId) ?? null } : {}),
        };
      }),
      pagination: gateway.pagination
        ? { ...gateway.pagination, page }
        : {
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
        pollActivity: this.runtime.isEnabled('activity-feed-cip179'),
        actions: this.gatewayActions,
        delegations: this.drepDelegations,
        ballots: this.budgetBallots,
        names: this.drepNames,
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
      this.drepDelegations,
    );
  }

  private async gatewayEpoch(): Promise<number> {
    const epoch = await cachedChainEpoch(this.blockfrostService);
    if (epoch === null)
      throw new ServiceUnavailableException('Chain epoch is unavailable');
    return epoch;
  }

  private compareDirectoryRows(
    rowA: { drep: Drep },
    rowB: { drep: Drep },
    sortCol: string,
    sortOrder: string,
  ): number {
    const a = rowA.drep;
    const b = rowB.drep;
    let valA: number | Date | null;
    let valB: number | Date | null;

    // Searches send voting power, live stake and name to the gateway, so only
    // the local delegator, vote and updated sorts are ordered here.
    if (sortCol === 'delegationVoteCount') {
      valA = a.delegationVoteCount;
      valB = b.delegationVoteCount;
    } else if (sortCol === 'governanceVoteCount') {
      valA = a.governanceVoteCount;
      valB = b.governanceVoteCount;
    } else {
      valA = a.updatedAt;
      valB = b.updatedAt;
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

  /** What can be shown for a row the gateway could not name; null when it needs nothing. */
  private async resolveMetadata(
    drep: Drep,
    hit?: DRepSearchHit,
  ): Promise<ResolvedMetadata | null> {
    if (!this.anchors || hit?.metadata_status === 'available') return null;
    if (!hit) {
      const source = unloadedDrepMetadata(drep.metadata);
      return source && resolveDrepMetadata(source, this.anchors);
    }
    const profile = await gatewayDrepProfile(
      this.blockfrostService,
      drep.drepId,
    );
    return profile.status === 'found'
      ? resolveDrepMetadata(profile.metadata, this.anchors)
      : null;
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
