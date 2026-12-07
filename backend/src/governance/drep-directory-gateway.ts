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

export const DREP_DIRECTORY_NAME_SQL = `COALESCE(drep.metadata->'json_metadata'->'body'->'givenName'->>'@value', drep.metadata->'json_metadata'->'body'->>'givenName', '')`;

function pageAliases(rows: PinnedDRepRow[]): string[] {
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

export async function loadGatewayDirectoryRows(
  gateway: BlockfrostService,
  db: DataSource,
  search: string,
  query?: PinnedPageQuery,
) {
  const network = gateway.gatewayDrepDirectorySnapshotNetwork;
  const page =
    query && network ? await getPinnedDRepPage(gateway, query) : null;
  const pinned =
    !query && network ? await getPinnedDRepDirectory(gateway) : null;
  const snapshot: (GatewayDrep | PinnedDRepRow)[] | null | undefined = network
    ? (page?.rows ?? pinned?.rows)
    : await cachedDirectory(gateway);
  if (!snapshot) throw directoryUnavailable();
  const joinKey = network ? pinnedDirectoryKey : drepAliasKey;
  const localIds = page ? pageAliases(page.rows) : null;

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
          },
          order: { updatedAt: 'DESC', drepId: 'ASC' },
        });
  const aliases = new Map<string, string>();
  const idsByKey = new Map<string, string[]>();
  const campaignByKey = new Map<string, Drep>();
  const latestByKey = new Map<string, Drep>();
  for (const row of indexed) {
    const key = joinKey(row);
    if (network && snapshotDrepAlias(row.drepId) !== key) continue;
    aliases.set(row.drepId, key);
    if (!idsByKey.has(key)) idsByKey.set(key, []);
    idsByKey.get(key).push(row.drepId);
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
    return Object.assign(new Drep(), {
      drepId: row.drep_id,
      hex: row.hex,
      active: native?.active ?? !row.retired,
      retired: row.retired,
      hasScript: row.has_script,
      delegationVoteCount: native?.delegating_addresses,
      governanceVoteCount: native?.voted_actions,
      votingPowerAda: formatLovelaceAsAda(BigInt(row.amount)),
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
      key = network ? snapshotDrepAlias(id) : drepIdAliasKey(id);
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
  const source = {
    keyForId,
    hasIndexedDRep,
    pinnedFreshness,
    pagination: page?.pagination,
    localIds,
  };
  if (!search) return { rows, ...source };

  // Keep Postgres's ILIKE and pg_trgm semantics when the metadata is not local.
  const searchRows = rows.map((row) => ({
    drep_id: row.drepId,
    hex: row.hex,
    aliases: idsByKey.get(keyForId(row.drepId)) ?? [],
    metadata: {
      json_metadata: {
        body: { givenName: row.metadata?.json_metadata?.body?.givenName },
      },
    },
  }));
  const matches = await db.query<{ drep_id: string }[]>(
    `SELECT drep_id FROM jsonb_to_recordset($1::jsonb)
       AS drep(drep_id text, hex text, aliases text[], metadata jsonb)
     WHERE drep_id ILIKE $2 OR hex ILIKE $2
        OR EXISTS (SELECT 1 FROM unnest(aliases) AS alias(id) WHERE alias.id ILIKE $2)
        OR ${DREP_DIRECTORY_NAME_SQL} ILIKE $2 OR ${DREP_DIRECTORY_NAME_SQL} % $3`,
    [JSON.stringify(searchRows), `%${search}%`, search],
  );
  const matched = new Set(matches.map(({ drep_id }) => drep_id));
  return {
    rows: rows.filter((row) => matched.has(row.drepId)),
    ...source,
  };
}
