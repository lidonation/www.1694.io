import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { drepGivenName } from '../governance-core/drep/drep-given-name';
import {
  resolveDrepMetadata,
  unloadedDrepMetadata,
} from '../governance-core/drep/gateway-drep-profile';
import {
  DREP_NAMES_KEY,
  DREP_NAMES_TTL_SECONDS,
  foldDrepName,
  type RecoveredDrepName,
} from '../governance-core/governance/drep-names';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance-core/governance/gateway-actions';
import {
  DREP_DIRECTORY_PAGE_SIZE,
  getPinnedDRepPage,
  type DirectoryGateway,
  type PinnedDRepRow,
} from '../governance-core/governance/pinned-drep-directory';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';

type Fetcher = Pick<MetadataFetcher, 'fetch'>;

/** Lists the names of DReps the gateway's search index cannot name, for the API to search. */
@Processor(Queues.DREP_NAMES, { metrics: WORKER_METRICS })
export class DrepNames extends WorkerHost {
  constructor(
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
    private readonly fetcher: MetadataFetcher,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {
    super();
  }

  async process() {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'preview' && network !== 'mainnet')
      return { skipped: 'no-directory' };
    const rows = await this.unnamedRows(network);
    // Recovered documents and page holds are cached per object. Fresh ones end with the run.
    const fetcher: Fetcher = {
      fetch: (...args) => this.fetcher.fetch(...args),
    };
    const previous = new Map(
      ((await this.cache.get<RecoveredDrepName[]>(DREP_NAMES_KEY)) ?? []).map(
        (entry) => [entry.hit.id, entry],
      ),
    );
    const names = (
      await mapBounded(rows, (row) =>
        this.nameRow(row, fetcher, previous.get(row.drep_id)),
      )
    ).filter((entry) => entry !== null);
    await this.cache.set(DREP_NAMES_KEY, names, DREP_NAMES_TTL_SECONDS);
    return { unnamed: rows.length, recovered: names.length };
  }

  private async unnamedRows(network: 'preview' | 'mainnet') {
    const gateway: DirectoryGateway = {
      gatewayDrepDirectorySnapshotNetwork: network,
      readGatewayGovernance: (...args) =>
        this.chain.readGatewayGovernance(...args),
    };
    const rows = new Map<string, PinnedDRepRow>();
    for (let page = 1, pages = 1; page <= pages; page++) {
      const result = await getPinnedDRepPage(gateway, {
        page,
        limit: DREP_DIRECTORY_PAGE_SIZE,
        registration: 'registered_or_retired',
      });
      pages = result.pagination.totalPages;
      for (const row of result.rows)
        if (unloadedDrepMetadata(row.metadata)) rows.set(row.drep_id, row);
    }
    return [...rows.values()];
  }

  private async nameRow(
    row: PinnedDRepRow,
    fetcher: Fetcher,
    previous?: RecoveredDrepName,
  ): Promise<RecoveredDrepName | null> {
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
    const name = found ? foldDrepName(found) : kept;
    if (!name) return null;
    const active = row.active ? 'active' : 'inactive';
    return {
      name,
      anchorHash,
      amount: row.amount,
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
