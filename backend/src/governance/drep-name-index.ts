import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { drepGivenName } from '../drep/drep-given-name';
import {
  resolveDrepMetadata,
  unloadedDrepMetadata,
} from '../drep/gateway-drep-profile';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { mapBounded } from './gateway-actions';
import { gatewayFailureReason } from './gateway-failure';
import {
  matchesFilters,
  type DRepSearchHit,
  type SearchFilters,
} from './gateway-governance-search';
import { getPinnedDRepPage, type PinnedDRepRow } from './pinned-drep-directory';

const refreshMs = 15 * 60_000;
const retryMs = 60_000;
const pageSize = 100;

type Fetcher = Pick<MetadataFetcher, 'fetch'>;
type DrepFilters = Extract<SearchFilters, { type: 'drep' }>;
type Named = {
  hit: DRepSearchHit;
  name: string;
  amount: bigint;
  anchorHash: string;
};

const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

const compare = (a: bigint, b: bigint) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};
const liveStake = ({ hit }: Named) => BigInt(hit.live_stake?.lovelace ?? 0);
const comparators: Record<
  NonNullable<DrepFilters['sort']>,
  (a: Named, b: Named) => number
> = {
  name: (a, b) => a.name.localeCompare(b.name),
  voting_power: (a, b) => compare(a.amount, b.amount),
  live_stake: (a, b) => compare(liveStake(a), liveStake(b)),
};

/** Names of DReps the gateway's search index cannot name, held in memory only. */
@Injectable()
export class DrepNameIndex implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DrepNameIndex.name);
  private named: Named[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;

  constructor(
    private readonly gateway: BlockfrostService,
    private readonly fetcher: MetadataFetcher,
  ) {}

  onModuleInit() {
    if (this.gateway.gatewayDrepDirectorySnapshotNetwork) void this.run();
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private async run() {
    const refreshed = await this.refresh();
    if (this.stopped) return;
    this.timer = setTimeout(
      () => void this.run(),
      refreshed ? refreshMs : retryMs,
    ).unref();
  }

  async refresh(): Promise<boolean> {
    try {
      const rows = await this.unnamedRows();
      // Recovered documents are cached per fetcher object. A separate one keeps
      // this walk from evicting the documents visitors read, and frees its own.
      const fetcher: Fetcher = {
        fetch: (...args) => this.fetcher.fetch(...args),
      };
      const previous = new Map(
        this.named.map((entry) => [entry.hit.id, entry]),
      );
      const named = await mapBounded(rows, (row) =>
        this.nameRow(row, fetcher, previous.get(row.drep_id)),
      );
      this.named = named.filter((entry) => entry !== null);
      return true;
    } catch (error) {
      this.logger.warn(
        `DRep name index not refreshed (${gatewayFailureReason(error)})`,
      );
      return false;
    }
  }

  search(q: string, filters: DrepFilters): DRepSearchHit[] {
    const wanted = fold(q);
    if (!wanted) return [];
    const direction = filters.order === 'asc' ? 1 : -1;
    const sort = comparators[filters.sort ?? 'voting_power'];
    return this.named
      .filter(
        ({ hit, name }) =>
          name.includes(wanted) && matchesFilters(hit, filters),
      )
      .sort((a, b) => direction * sort(a, b) || (a.hit.id < b.hit.id ? -1 : 1))
      .map(({ hit }) => hit);
  }

  private async unnamedRows() {
    // Page caches and failure holds are kept per gateway object. A separate one
    // keeps this walk from evicting, or blocking, the pages visitors read.
    const reader = {
      gatewayDrepDirectorySnapshotNetwork:
        this.gateway.gatewayDrepDirectorySnapshotNetwork,
      readGatewayGovernance: (
        ...args: Parameters<BlockfrostService['readGatewayGovernance']>
      ) => this.gateway.readGatewayGovernance(...args),
    } as BlockfrostService;
    const rows = new Map<string, PinnedDRepRow>();
    for (let page = 1, pages = 1; page <= pages; page++) {
      const result = await getPinnedDRepPage(reader, {
        page,
        limit: pageSize,
        registration: 'registered_or_retired',
      });
      if (!result) break;
      pages = result.pagination.totalPages;
      for (const row of result.rows)
        if (unloadedDrepMetadata(row.metadata)) rows.set(row.drep_id, row);
    }
    return [...rows.values()];
  }

  private async nameRow(
    row: PinnedDRepRow,
    fetcher: Fetcher,
    previous?: Named,
  ): Promise<Named | null> {
    const source = unloadedDrepMetadata(row.metadata);
    if (!source || !row.metadata) return null;
    const { metadata, unverifiedName } = await resolveDrepMetadata(
      source,
      fetcher,
    );
    const anchorHash = row.metadata.hash;
    const found =
      metadata.status === 'loaded'
        ? drepGivenName(metadata.document)
        : unverifiedName;
    // A failed read says nothing new while the on-chain hash is the same.
    const kept =
      metadata.status === 'unavailable' && previous?.anchorHash === anchorHash
        ? previous.name
        : null;
    const name = found ? fold(found) : kept;
    if (!name) return null;
    const active = row.active ? 'active' : 'inactive';
    return {
      name,
      anchorHash,
      amount: BigInt(row.amount),
      hit: {
        type: 'drep',
        id: row.drep_id,
        credential: row.has_script ? 'script' : 'key',
        status: row.retired ? 'retired' : active,
        title: null,
        metadata_status: 'missing',
        ...(row.live_stake ? { live_stake: row.live_stake } : {}),
      },
    };
  }
}
