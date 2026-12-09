import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import { In, type DataSource } from 'typeorm';
import {
  DREP_DIRECTORY_PAGE_SIZE,
  type BlockfrostService,
} from '../blockfrost/blockfrost.service';
import { Drep } from '../entities/governance/drep.entity';
import {
  drepAliasKey,
  drepIdAliasKey,
  formatLovelaceAsAda,
  isVotingOption,
} from './drep-stake.util';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { gatewayFailureReason } from './gateway-failure';
import { mapBounded } from './gateway-actions';
import {
  searchGovernance,
  searchUnavailable,
  type DRepSearchHit,
  type SearchFilters,
} from './gateway-governance-search';
import {
  DIRECTORY_UNAVAILABLE,
  gatewayDrepRow,
  getPinnedDRepDirectory,
  getPinnedDRepPage,
  pinnedDirectoryKey,
  type PinnedDRepRow,
  type PinnedPageQuery,
} from './pinned-drep-directory';

const DIRECTORY_MAX_PAGES = 50;
const DIRECTORY_READ_TIMEOUT_MS = 3_000;
const DIRECTORY_CACHE_MS = 5 * 60_000;
const DIRECTORY_RETRY_MS = 60_000;

// These fields are from the enriched db-sync list, not its plain v0 fallback.
const gatewayPage = z.array(gatewayDrepRow).max(DREP_DIRECTORY_PAGE_SIZE);

type GatewayDrep = z.infer<typeof gatewayPage>[number];
const logger = new Logger('GatewayDRepDirectory');
const cache = new WeakMap<
  BlockfrostService,
  {
    value?: GatewayDrep[];
    expiresAt: number;
    inFlight?: Promise<GatewayDrep[]>;
  }
>();

async function readDirectory(
  gateway: BlockfrostService,
): Promise<GatewayDrep[]> {
  const signal = AbortSignal.timeout(DIRECTORY_READ_TIMEOUT_MS);
  const result = new Map<string, GatewayDrep>();
  for (let page = 1; page <= DIRECTORY_MAX_PAGES; page++) {
    const rows = gatewayPage.parse(
      await gateway.readGatewayDrepDirectoryPage(page, signal),
    );
    for (const row of rows) {
      if (result.has(row.drep_id) || (!row.hex && !isVotingOption(row.drep_id)))
        throw new Error('Inconsistent gateway DRep list');
      result.set(row.drep_id, row);
    }
    if (rows.length < DREP_DIRECTORY_PAGE_SIZE && result.size) {
      return [...result.values()];
    }
    if (!result.size) break;
  }
  throw new Error('Gateway DRep list is empty or exceeds the directory limit');
}

const directoryUnavailable = () =>
  new ServiceUnavailableException(DIRECTORY_UNAVAILABLE);

/**
 * The gateway's DRep list, cached in memory. A failed refresh keeps serving the
 * last list it read; with none, the directory is unavailable.
 */
async function cachedDirectory(
  gateway: BlockfrostService,
): Promise<GatewayDrep[]> {
  let entry = cache.get(gateway);
  if (!entry) {
    entry = { expiresAt: 0 };
    cache.set(gateway, entry);
  }
  if (entry.expiresAt > Date.now()) {
    if (entry.value) return entry.value;
    throw directoryUnavailable();
  }
  const current = entry;
  current.inFlight ??= readDirectory(gateway)
    .then((value) => {
      current.value = value;
      current.expiresAt = Date.now() + DIRECTORY_CACHE_MS;
      return value;
    })
    .catch((error: unknown) => {
      current.expiresAt = Date.now() + DIRECTORY_RETRY_MS;
      logger.warn(
        `Enriched DRep list unavailable (${gatewayFailureReason(error)})`,
      );
      if (current.value) return current.value;
      throw directoryUnavailable();
    })
    .finally(() => {
      current.inFlight = undefined;
    });
  // An expired list keeps serving until its refresh settles, so only a cold or
  // failed load makes a directory request wait on the gateway.
  return current.value ?? current.inFlight;
}

const searchDetail = z.object({
  drep_id: z.string(),
  amount: z.string().regex(/^\d{1,17}$/),
  has_script: z.boolean(),
});

type Search = {
  q: string;
  filters: Extract<SearchFilters, { type: 'drep' }>;
  range?: { offset: number; size: number };
};

function hitCredential(hit: DRepSearchHit) {
  try {
    const { words } = bech32.decode(hit.id);
    const hex = Buffer.from(bech32.fromWords(words)).toString('hex');
    const has_script = hit.credential === 'script';
    if (hex.length === 58 && hex.startsWith(has_script ? '23' : '22'))
      return { drep_id: hit.id, hex, has_script };
  } catch {
    // Reject malformed credentials rather than joining their app records.
  }
  throw searchUnavailable();
}

function pageAliases(
  rows: Pick<GatewayDrep, 'drep_id' | 'hex' | 'has_script'>[],
): string[] {
  return rows.flatMap((row) => {
    if (isVotingOption(row.drep_id)) return [row.drep_id];
    const words = bech32.toWords(Buffer.from(row.hex.slice(2), 'hex'));
    const legacy = row.has_script ? ['drep_script'] : ['drep_vkh', 'drep'];
    return [
      row.drep_id,
      ...legacy.map((prefix) => bech32.encode(prefix, words)),
    ];
  });
}

export async function readSearchVotingPower(
  gateway: BlockfrostService,
  rows: Drep[],
) {
  const signal = AbortSignal.timeout(DIRECTORY_READ_TIMEOUT_MS);
  return mapBounded(rows, async (row) => {
    const detail = searchDetail.safeParse(
      await gateway
        .readGatewayDrepProfile(row.drepId, 'detail', signal)
        .catch(() => null),
    );
    if (
      !detail.success ||
      snapshotDrepAlias(detail.data.drep_id) !== row.drepId ||
      detail.data.has_script !== row.hasScript
    )
      throw searchUnavailable();
    return formatLovelaceAsAda(BigInt(detail.data.amount));
  });
}

export async function loadGatewayDirectoryRows(
  gateway: BlockfrostService,
  db: DataSource,
  search: Search | null,
  query?: PinnedPageQuery,
) {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  const found = search
    ? await searchGovernance(gateway, search.q, search.filters, search.range)
    : null;
  const hits = new Map(found?.hits.map((hit) => [hit.id, hit]));
  const searchedKeys = found?.hits.map(hitCredential);
  const page =
    query && network ? await getPinnedDRepPage(gateway, query) : null;
  const pinned =
    !query && network && !found ? await getPinnedDRepDirectory(gateway) : null;
  const snapshot =
    searchedKeys?.map((credential) => ({
      ...credential,
      amount: null,
      retired: hits.get(credential.drep_id)?.status === 'retired',
      metadata: null,
      voted_actions: undefined,
      delegating_addresses: undefined,
      active: undefined,
    })) ??
    (network ? (page?.rows ?? pinned?.rows) : await cachedDirectory(gateway));
  if (!snapshot) throw directoryUnavailable();
  const joinKey = network || found ? pinnedDirectoryKey : drepAliasKey;
  const aliasRows = searchedKeys ?? page?.rows;
  const localIds = aliasRows ? pageAliases(aliasRows) : null;

  const indexed =
    localIds?.length === 0
      ? []
      : await db.getRepository(Drep).find({
          ...(localIds ? { where: { drepId: In(localIds) } } : {}),
          select: {
            drepId: true,
            hex: true,
            hasScript: true,
            isClaimed: true,
            voltaireDrepId: true,
            updatedAt: true,
            createdAt: true,
            ...(found ? { governanceVoteCount: true } : {}),
          },
          order: { updatedAt: 'DESC', drepId: 'ASC' },
        });
  const aliases = new Map<string, string>();
  const campaignByKey = new Map<string, Drep>();
  const latestByKey = new Map<string, Drep>();
  for (const row of indexed) {
    const key = joinKey(row);
    if ((network || found) && snapshotDrepAlias(row.drepId) !== key) continue;
    aliases.set(row.drepId, key);
    if (!latestByKey.has(key)) latestByKey.set(key, row);
    if (row.isClaimed && !campaignByKey.has(key)) campaignByKey.set(key, row);
  }
  const rows = snapshot.map((row): Drep => {
    const credential = {
      drepId: row.drep_id,
      hex: row.hex,
      hasScript: row.has_script,
    };
    const key = joinKey(credential);
    const native = 'voted_actions' in row ? row : undefined;
    aliases.set(row.drep_id, key);
    const campaign = campaignByKey.get(key);
    const local = latestByKey.get(key);
    const hit = hits.get(row.drep_id);
    return Object.assign(new Drep(), {
      drepId: row.drep_id,
      hex: row.hex,
      active: hit ? hit.status === 'active' : (native?.active ?? !row.retired),
      retired: hit ? hit.status === 'retired' : row.retired,
      hasScript: row.has_script,
      delegationVoteCount: native?.delegating_addresses,
      governanceVoteCount:
        native?.voted_actions ??
        (hit ? (local?.governanceVoteCount ?? null) : undefined),
      votingPowerAda:
        row.amount === null ? null : formatLovelaceAsAda(BigInt(row.amount)),
      metadata: row.metadata,
      isClaimed: !!campaign,
      voltaireDrepId: campaign?.voltaireDrepId ?? null,
      createdAt: local?.createdAt ?? null,
      updatedAt: local?.updatedAt ?? null,
    });
  });
  const keyForId = (id: string) => {
    let key = aliases.get(id);
    if (key === undefined) {
      key = network || found ? snapshotDrepAlias(id) : drepIdAliasKey(id);
      aliases.set(id, key);
    }
    return key;
  };
  const hasIndexedDRep = (id: string) => latestByKey.has(keyForId(id));
  const pinnedFreshness =
    page?.freshness ??
    (pinned
      ? {
          updatedAt: pinned.figures.updatedAt,
          epoch: pinned.figures.epoch,
          chainEpoch: pinned.figures.chainEpoch,
        }
      : null);
  return {
    rows,
    keyForId,
    hasIndexedDRep,
    pinnedFreshness,
    hits,
    searchTotal: found?.total,
    pagination: page?.pagination,
    localIds,
  };
}
