import { ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { z } from 'zod';
import { type DataSource } from 'typeorm';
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
  getPinnedDRepPage,
  pinnedDirectoryKey,
  type PinnedDRepRow,
  type PinnedPageQuery,
} from './pinned-drep-directory';

const DIRECTORY_READ_TIMEOUT_MS = 3_000;

// Numbered browsing supports descending voting power and both live-stake orders.
export const DIRECTORY_NEEDS_SEARCH =
  'Sort by voting power, highest first, or live stake in either direction. Search to use other sorts, match ranking or the campaign filter.';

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

/**
 * Puts `named`, matches the gateway's index lacks, ahead of its own results.
 * Totals and offsets count both lists.
 */
async function searchWithNames(
  gateway: BlockfrostService,
  { q, filters, range }: Search,
  named: DRepSearchHit[],
) {
  if (!named.length) return searchGovernance(gateway, q, filters, range);
  const first = range
    ? named.slice(range.offset, range.offset + range.size)
    : named;
  const rest = range ? range.size - first.length : Infinity;
  const found = await searchGovernance(
    gateway,
    q,
    filters,
    range && {
      offset: Math.max(0, range.offset - named.length),
      size: Math.max(1, rest),
    },
  );
  const ids = new Set(named.map((hit) => hit.id));
  const others = found.hits.filter((hit) => !ids.has(hit.id));
  const repeated = found.hits.length - others.length;
  return {
    ...found,
    hits: [...first, ...others.slice(0, rest)],
    total: found.total + named.length - repeated,
  };
}

/** A list request is either one native search or one numbered gateway page. */
export type DirectorySource =
  { search: Search; page?: never } | { search?: never; page: PinnedPageQuery };

export async function loadGatewayDirectoryRows(
  gateway: BlockfrostService,
  db: DataSource,
  source: DirectorySource,
  named: DRepSearchHit[] = [],
) {
  // Without a pinned network there is no paged gateway read to answer from.
  if (!gateway.gatewayDrepDirectorySnapshotNetwork)
    throw directoryUnavailable();
  const { search, page: query } = source;
  const found = search ? await searchWithNames(gateway, search, named) : null;
  const hits = new Map(found?.hits.map((hit) => [hit.id, hit]));
  const searchedKeys = found?.hits.map(hitCredential);
  const page = query ? await getPinnedDRepPage(gateway, query) : null;
  const snapshot =
    searchedKeys?.map((credential) => ({
      ...credential,
      amount: null,
      retired: hits.get(credential.drep_id)?.status === 'retired',
      metadata: null,
      voted_actions: undefined,
      delegating_addresses: undefined,
      active: undefined,
    })) ?? page?.rows;
  if (!snapshot) throw directoryUnavailable();
  const localIds = pageAliases(snapshot);

  // Claims are app data; every chain field comes from the gateway row.
  const claims = !localIds.length
    ? []
    : await db.query<Array<{ drep_bech32: string; id: number }>>(
        `SELECT s.drep_bech32, MIN(s."drepId") AS id FROM signature s
          JOIN drep d ON d.id=s."drepId" AND d."deletedAt" IS NULL
         WHERE s.drep_bech32=ANY($1::text[]) GROUP BY s.drep_bech32`,
        [localIds],
      );
  const aliases = new Map<string, string>();
  const claimByKey = new Map<string, number>();
  for (const claim of claims) {
    const key = snapshotDrepAlias(claim.drep_bech32);
    const seen = claimByKey.get(key);
    if (seen === undefined || claim.id < seen) claimByKey.set(key, claim.id);
  }
  const rows = snapshot.map((row): Drep => {
    const credential = {
      drepId: row.drep_id,
      hex: row.hex,
      hasScript: row.has_script,
    };
    const key = pinnedDirectoryKey(credential);
    aliases.set(row.drep_id, key);
    const claim = claimByKey.get(key);
    const hit = hits.get(row.drep_id);
    return Object.assign(new Drep(), {
      drepId: row.drep_id,
      hex: row.hex,
      active: hit ? hit.status === 'active' : (row.active ?? !row.retired),
      retired: hit ? hit.status === 'retired' : row.retired,
      hasScript: row.has_script,
      delegationVoteCount: row.delegating_addresses,
      governanceVoteCount: row.voted_actions ?? (hit ? null : undefined),
      votingPowerAda:
        row.amount === null ? null : formatLovelaceAsAda(BigInt(row.amount)),
      metadata: row.metadata,
      isClaimed: claim !== undefined,
      voltaireDrepId: claim ?? null,
      createdAt: null,
      updatedAt: null,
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
  const pinnedFreshness = page?.freshness ?? null;
  return {
    rows,
    keyForId,
    pinnedFreshness,
    hits,
    liveStake: new Map(page?.rows.map((row) => [row.drep_id, row.live_stake])),
    searchTotal: found?.total,
    pagination: page?.pagination,
    localIds,
  };
}
