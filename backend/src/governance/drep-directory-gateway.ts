import { ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import { In, type DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { Drep } from '../entities/governance/drep.entity';
import { formatLovelaceAsAda, isVotingOption } from './drep-stake.util';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { mapBounded } from './gateway-actions';
import {
  searchGovernance,
  searchUnavailable,
  type DRepSearchHit,
  type SearchFilters,
} from './gateway-governance-search';
import {
  DIRECTORY_UNAVAILABLE,
  getPinnedDRepDirectory,
  getPinnedDRepPage,
  pinnedDirectoryKey,
  type PinnedDRepRow,
  type PinnedPageQuery,
} from './pinned-drep-directory';

const DIRECTORY_READ_TIMEOUT_MS = 3_000;

const directoryUnavailable = () =>
  new ServiceUnavailableException(DIRECTORY_UNAVAILABLE);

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
  rows: Pick<PinnedDRepRow, 'drep_id' | 'hex' | 'has_script'>[],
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
  // Without a pinned network there is no paged gateway read to answer from.
  if (!gateway.gatewayDrepDirectorySnapshotNetwork)
    throw directoryUnavailable();
  const found = search
    ? await searchGovernance(gateway, search.q, search.filters, search.range)
    : null;
  const hits = new Map(found?.hits.map((hit) => [hit.id, hit]));
  const searchedKeys = found?.hits.map(hitCredential);
  const page = query ? await getPinnedDRepPage(gateway, query) : null;
  const pinned =
    !query && !found ? await getPinnedDRepDirectory(gateway) : null;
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
    page?.rows ??
    pinned?.rows;
  if (!snapshot) throw directoryUnavailable();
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
    const key = pinnedDirectoryKey(row);
    if (snapshotDrepAlias(row.drepId) !== key) continue;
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
    const key = pinnedDirectoryKey(credential);
    aliases.set(row.drep_id, key);
    const campaign = campaignByKey.get(key);
    const local = latestByKey.get(key);
    const hit = hits.get(row.drep_id);
    return Object.assign(new Drep(), {
      drepId: row.drep_id,
      hex: row.hex,
      active: hit ? hit.status === 'active' : (row.active ?? !row.retired),
      retired: hit ? hit.status === 'retired' : row.retired,
      hasScript: row.has_script,
      delegationVoteCount: row.delegating_addresses,
      governanceVoteCount:
        row.voted_actions ??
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
      key = snapshotDrepAlias(id);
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
