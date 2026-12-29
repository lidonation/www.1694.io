import { liveStakeAmount } from './gateway-live-stake';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../action-surveys/shared/gateway-governance';
import { governanceActionTypes } from '../governance-actions/governance-actions.schemas';
import { canonicalActionId } from '../../action-surveys/shared/action-id';

const unsigned = z.number().int().nonnegative();
const metadata = {
  title: z
    .string()
    .refine((s) => [...s].length <= 256)
    .nullable(),
  metadata_status: z.enum(['available', 'missing', 'invalid']),
};
const drep = z.object({
  ...metadata,
  type: z.literal('drep'),
  live_stake: liveStakeAmount.optional(),
  id: z.string().regex(/^drep1[023456789acdefghjklmnpqrstuvwxyz]{53}$/),
  credential: z.enum(['key', 'script']),
  status: z.enum(['active', 'inactive', 'retired']),
});
const proposal = z.object({
  ...metadata,
  type: z.literal('proposal'),
  id: z.string().regex(/^gov_action1[023456789acdefghjklmnpqrstuvwxyz]+$/),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: unsigned.max(65535),
  action_type: z.enum(Object.values(governanceActionTypes)),
  status: z.enum([
    'voting_open',
    'ratified',
    'enacted',
    'expired',
    'dropped',
    'unknown',
  ]),
});
const token = z
  .string()
  .max(1024)
  .regex(/^[A-Za-z0-9._~-]+$/);
const searchEnvelope = z.object({
  source: z.literal('dbsync'),
  epoch: unsigned,
  block_height: unsigned.nullable(),
  slot: unsigned,
  updated_at: z.iso.datetime({ offset: true }),
  metadata_coverage: z.literal('indexed_only'),
  total: unsigned,
  data: z.array(z.discriminatedUnion('type', [drep, proposal])).max(50),
});
const pageSchema = searchEnvelope.extend({ next_cursor: token.nullable() });
const numberedPageSchema = searchEnvelope.extend({
  next_cursor: z.never().optional(),
  snapshot: token,
  pagination: z.object({
    page: unsigned.min(1),
    limit: unsigned.min(1).max(50),
    total: unsigned,
    total_pages: unsigned,
  }),
});
type Page = z.infer<typeof pageSchema>;
type Hit = Page['data'][number];
export type DRepSearchHit = z.infer<typeof drep>;
export type ProposalSearchHit = z.infer<typeof proposal>;

export type SearchFilters =
  | {
      type: 'drep';
      credential?: 'script';
      drep_status?: 'active' | 'inactive';
      include_retired: 'true' | 'false';
      sort?: 'name' | 'voting_power' | 'live_stake';
      order?: 'asc' | 'desc';
    }
  | {
      type: 'proposal';
      action_type?: ProposalSearchHit['action_type'];
      action_status?: ProposalSearchHit['status'];
      sort: 'newest' | 'oldest' | 'ending' | 'withdrawal';
    };

export const searchUnavailable = () =>
  new ServiceUnavailableException('On-chain search is unavailable.');

const maxReads = 100;
const deadlineMs = 8_000;

export function matchesFilters(hit: Hit, filters: SearchFilters) {
  if (hit.type === 'proposal' && filters.type === 'proposal')
    return (
      (!filters.action_type || hit.action_type === filters.action_type) &&
      (!filters.action_status || hit.status === filters.action_status)
    );
  if (hit.type === 'drep' && filters.type === 'drep')
    return (
      (!filters.credential || hit.credential === filters.credential) &&
      (filters.include_retired === 'true' || hit.status !== 'retired') &&
      (!filters.drep_status ||
        (hit.status === 'active') === (filters.drep_status === 'active'))
    );
  return false;
}

function validateHit(
  hit: Hit,
  filters: SearchFilters,
  identities: Set<string>,
) {
  const identity =
    hit.type === 'proposal' ? `${hit.tx_hash}#${hit.cert_index}` : hit.id;
  if (
    !matchesFilters(hit, filters) ||
    identities.has(identity) ||
    (hit.type === 'proposal' && hit.id !== canonicalActionId(identity)) ||
    (hit.metadata_status !== 'available' && hit.title !== null)
  )
    throw searchUnavailable();
  identities.add(identity);
}

function result<T extends SearchFilters>(
  { total, epoch, updated_at }: Pick<Page, 'total' | 'epoch' | 'updated_at'>,
  hits: Hit[],
) {
  return {
    hits: hits as Extract<Hit, { type: T['type'] }>[],
    total,
    epoch,
    updatedAt: updated_at,
  };
}

async function readNumberedSearch<T extends SearchFilters>(
  gateway: Pick<BlockfrostService, 'readGatewayGovernance'>,
  q: string,
  filters: T,
  pageNumber: number,
  limit: number,
) {
  try {
    const reply = numberedPageSchema.parse(
      await gateway.readGatewayGovernance(
        'search',
        { q, ...filters, page: pageNumber, limit },
        AbortSignal.timeout(deadlineMs),
      ),
    );
    const { page, limit: perPage, total, total_pages } = reply.pagination;
    if (
      page !== pageNumber ||
      perPage !== limit ||
      total !== reply.total ||
      total_pages !== Math.ceil(total / limit) ||
      reply.data.length !==
        Math.min(limit, Math.max(0, total - (page - 1) * limit))
    )
      throw searchUnavailable();
    const identities = new Set<string>();
    for (const hit of reply.data) validateHit(hit, filters, identities);
    return result<T>(reply, reply.data);
  } catch (error) {
    if (error instanceof GatewayGovernanceUnavailable && error.status === 400)
      throw new BadRequestException('Invalid on-chain search query.');
    throw searchUnavailable();
  }
}

export const MAX_SEARCH_LENGTH = 128;

/** Whether the gateway accepts these words, already trimmed. */
export const isSearchText = (q: string) =>
  [...q].length <= MAX_SEARCH_LENGTH &&
  /(?:[\p{Alphabetic}\p{N}].*){2}/su.test(q) &&
  !/\p{Cc}/u.test(q);

/** Read one proposal page when the window fits; keep cursor mode for other consumers. */
export async function searchGovernance<T extends SearchFilters>(
  gateway: Pick<BlockfrostService, 'readGatewayGovernance'>,
  input: string,
  filters: T,
  range?: { offset: number; size: number },
) {
  const q = input.trim();
  if (!isSearchText(q))
    throw new BadRequestException(
      'Search requires 2–128 characters, including at least two letters or numbers.',
    );
  if (
    filters.type === 'proposal' &&
    range &&
    range.size >= 1 &&
    range.size <= 50
  ) {
    const pageNumber = range.offset / range.size + 1;
    if (
      Number.isInteger(pageNumber) &&
      pageNumber >= 1 &&
      pageNumber <= 0xffff_ffff
    )
      return readNumberedSearch(gateway, q, filters, pageNumber, range.size);
  }
  const limit = range?.offset ? 50 : Math.min(range?.size ?? 50, 50);
  const signal = AbortSignal.timeout(deadlineMs);
  let reads = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    let first: Page | undefined;
    let after: string | null = null;
    let seen = 0;
    const identities = new Set<string>();
    const cursors = new Set<string>();
    const selected: Hit[] = [];
    try {
      do {
        if (++reads > maxReads) throw searchUnavailable();
        const page = pageSchema.parse(
          await gateway.readGatewayGovernance(
            'search',
            { q, ...filters, limit, ...(after ? { after } : {}) },
            signal,
          ),
        );
        first ??= page;
        if (
          page.total !== first.total ||
          page.slot !== first.slot ||
          page.epoch !== first.epoch ||
          page.block_height !== first.block_height ||
          page.updated_at !== first.updated_at ||
          page.data.length > limit ||
          seen + page.data.length > page.total ||
          (page.next_cursor === null) !==
            (seen + page.data.length === page.total) ||
          (page.next_cursor &&
            (!page.data.length || cursors.has(page.next_cursor)))
        )
          throw searchUnavailable();
        for (const hit of page.data) {
          validateHit(hit, filters, identities);
          if (
            !range ||
            (seen >= range.offset && seen - range.offset < range.size)
          )
            selected.push(hit);
          seen++;
        }
        after = page.next_cursor;
        if (after) cursors.add(after);
        if (
          range &&
          (range.offset >= page.total || seen - range.offset >= range.size)
        )
          break;
      } while (after);
      return result<T>(first, selected);
    } catch (error) {
      if (error instanceof GatewayGovernanceUnavailable) {
        if (error.status === 409 && after && attempt === 0) continue;
        if (error.status === 400 && !after)
          throw new BadRequestException('Invalid on-chain search query.');
      }
      throw searchUnavailable();
    }
  }
  throw searchUnavailable();
}
