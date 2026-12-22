import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { z } from 'zod';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { rewardCredential } from '../entity-wallet-links/wallet-link-chain';
import { resolveActionId } from './action-id';
import type { governanceActionTypes } from '../governance-actions/governance-actions.schemas';
import { gatewayFailureReason } from './gateway-failure';
import {
  gatewayPagination,
  matchesNumberedPage,
  MAX_NUMBERED_PAGE,
} from './gateway-numbered-page';
import {
  searchGovernance,
  type SearchFilters,
} from './gateway-governance-search';

/**
 * A whole-list read is shared through the chain cache for this long, so busy
 * history views cost at most one list walk per filter in this window.
 */
export const ACTION_LIST_TTL_SECONDS = 300;
/**
 * After the gateway rejects the `return_address` filter (a gateway without
 * it), counts come from the action list until this has passed.
 */
export const RETURN_FILTER_RETRY_MS = 10 * 60_000;
/** An anchor db-sync has not fetched, or could not, is asked about again after this. */
export const ANCHOR_RETRY_MS = 10 * 60_000;
const IPFS_ANCHOR_DEADLINE_MS = 1_500;
const IPFS_ANCHOR_TTL_SECONDS = 24 * 60 * 60;
const MAX_ACTIVE_IPFS_ANCHORS = 12;
const TIP_MS = 60_000;
const PAGE = 100;
const READ_CONCURRENCY = 8;
/** One numbered browse page; matches the pinned DRep directory's read deadline. */
const BROWSE_TIMEOUT_MS = 3_500;

const epoch = z.number().int().nonnegative().nullable();
const actionRow = z.object({
  id: z.string().min(1),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  cert_index: z.number().int().nonnegative(),
  governance_type: z.string().min(1),
  status: z.string().nullable(),
  deposit: z.string().regex(/^\d+$/).nullable(),
  return_address: z.string().nullable(),
  submitted_epoch: epoch,
  submitted_at: z.string().nullable(),
  expiration: epoch,
  ratified_epoch: epoch,
  enacted_epoch: epoch,
  dropped_epoch: epoch,
  expired_epoch: epoch,
  anchor_url: z.string().nullable(),
  anchor_hash: z.string().nullable(),
});
const proposalPageStatus = z.enum([
  'voting_open',
  'ratified',
  'enacted',
  'expired',
  'dropped',
  'unknown',
]);
const proposalPage = z.object({
  next_cursor: z.never().optional(),
  pagination: gatewayPagination,
  data: z
    .array(
      actionRow.extend({
        status: proposalPageStatus,
        cert_index: z.number().int().min(0).max(65535),
        submitted_at: z.iso.datetime({ offset: true }),
      }),
    )
    .max(PAGE),
});

const anchorRow = z.object({
  url: z.string().nullable().optional(),
  json_metadata: z.unknown().optional(),
  error: z.unknown().optional(),
});
const withdrawalRow = z.object({
  stake_address: z.string().min(1),
  amount: z.string().regex(/^\d+$/),
});
const tipData = z.object({
  epoch_seconds: z.number().int().positive(),
  epoch_start_time: z.number().int().nonnegative(),
});

export type GatewayAction = z.infer<typeof actionRow>;
type Tip = z.infer<typeof tipData> & ActionPoint;
export type ActionStatus =
  'voting' | 'ratified' | 'enacted' | 'expired' | 'dropped';
export type AnchorState = 'match' | 'mismatch' | 'unreachable';
export interface ActionAnchor {
  /** Null when db-sync has not fetched the document yet, or it could not be read. */
  state: AnchorState | null;
  document: unknown;
}
export interface ActionWithdrawal {
  address: string;
  amountLovelace: string;
  isScript: boolean;
}
/** The gateway's indexed point a read was answered at. */
export interface ActionPoint {
  updatedAt: string;
  epoch: number;
}
export interface ProposalBrowseQuery {
  page: number;
  limit: number;
  sort: 'newest' | 'oldest' | 'ending' | 'withdrawal';
  type?: (typeof governanceActionTypes)[keyof typeof governanceActionTypes];
  status?: z.infer<typeof proposalPageStatus>;
}
export interface ProposalBrowsePage extends ActionPoint {
  rows: z.infer<typeof proposalPage>['data'];
  total: number;
}
/** Every action a filter matched, read page by page at request time. */
export interface ActionList extends ActionPoint {
  actions: GatewayAction[];
}
/** Filters for reading every matching action. */
export interface ActionListFilter {
  type?: (typeof governanceActionTypes)[keyof typeof governanceActionTypes];
}
export interface ActionWithPoint extends ActionPoint {
  action: GatewayAction;
}

/** Shared gateway cache. Mutable answers must supply a bounded TTL. */
export interface ChainCache {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
}
export const CHAIN_CACHE = Symbol('CHAIN_CACHE');

/** Runs `read` over `items` with bounded concurrency, keeping order. */
export async function mapBounded<T, R>(
  items: T[],
  read: (item: T) => Promise<R>,
  concurrency = READ_CONCURRENCY,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency)
    results.push(
      ...(await Promise.all(items.slice(i, i + concurrency).map(read))),
    );
  return results;
}

const anchorKey = (a: Pick<GatewayAction, 'anchor_hash' | 'anchor_url'>) =>
  `anchor:${a.anchor_hash}:${a.anchor_url}`;

export const actionRef = (a: Pick<GatewayAction, 'tx_hash' | 'cert_index'>) =>
  `${a.tx_hash}#${a.cert_index}`;

/** Lifecycle status at `at`; a historical read ignores events after it. */
export function actionStatus(
  a: Pick<
    GatewayAction,
    | 'enacted_epoch'
    | 'ratified_epoch'
    | 'expired_epoch'
    | 'dropped_epoch'
    | 'expiration'
  >,
  at: number | null,
  historical = false,
): ActionStatus {
  const occurred = (value: number | null) =>
    value !== null && (!historical || (at !== null && value <= at));
  if (occurred(a.enacted_epoch)) return 'enacted';
  if (occurred(a.ratified_epoch)) return 'ratified';
  if (occurred(a.expired_epoch)) return 'expired';
  if (occurred(a.dropped_epoch)) return 'dropped';
  if (at !== null && a.expiration !== null && a.expiration < at)
    return 'expired';
  return 'voting';
}

/** `<tx hash>#<index>` for a well-formed action ID; null for anything else. */
function canonicalRef(input: string): string | null {
  try {
    return resolveActionId(input);
  } catch (error) {
    if (error instanceof BadRequestException) return null;
    throw error;
  }
}

const unavailable = (reason: string) =>
  new ServiceUnavailableException(
    `Governance actions are unavailable (${reason}).`,
  );

/**
 * Governance actions read from the Cardano gateway at request time: by ID, by
 * status, or every action of a filter for the few views that summarise the
 * whole history. No copy of the action list is kept. Anchor documents,
 * withdrawals and descriptions never change once on chain, so they are kept
 * in the shared cache. Nothing is written to the app database.
 */
@Injectable()
export class GatewayActions {
  private readonly logger = new Logger(GatewayActions.name);
  /** Until when the gateway is known not to support `return_address`. */
  private returnFilterUnsupportedUntil = 0;
  /** List walks in flight, so concurrent requests share one; empty when idle. */
  private readonly listing = new Map<string, Promise<ActionList>>();
  /** Withdrawals never change once on chain; kept here so a page never re-reads them. */
  private readonly withdrawalMemo = new Map<string, ActionWithdrawal[]>();
  private readonly pendingAnchors = new Map<
    string,
    { until: number; value: ActionAnchor }
  >();
  private readonly ipfsAnchors = new Map<
    string,
    Promise<ActionAnchor | null>
  >();
  private tip?: {
    until: number;
    value: Promise<Tip>;
  };

  constructor(
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
    private readonly metadata: MetadataFetcher,
  ) {}

  async browseProposals(
    query: ProposalBrowseQuery,
  ): Promise<ProposalBrowsePage> {
    // The gateway's page is u32. Use the last representable page for the count.
    const request = { ...query, page: Math.min(query.page, MAX_NUMBERED_PAGE) };
    try {
      const answer = await this.chain.readGatewayGovernance(
        'proposals',
        request,
        AbortSignal.timeout(BROWSE_TIMEOUT_MS),
      );
      const { data, pagination } = proposalPage.parse(answer);
      if (!matchesNumberedPage(pagination, request, data.length))
        throw unavailable('inconsistent proposal page');
      const refs = new Set<string>();
      for (const row of data) {
        const ref = actionRef(row);
        if (
          refs.has(ref) ||
          (query.type && row.governance_type !== query.type) ||
          (query.status && row.status !== query.status)
        )
          throw unavailable('unexpected proposal row');
        refs.add(ref);
      }
      if (query.page !== request.page && query.page <= pagination.total_pages)
        throw unavailable('proposal page exceeds gateway range');
      return {
        rows: query.page === request.page ? data : [],
        total: pagination.total,
        updatedAt: new Date(answer.updated_at).toISOString(),
        epoch: answer.epoch,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw unavailable(gatewayFailureReason(error));
    }
  }

  /** A numbered window of the gateway's pinned proposal search results. */
  searchProposals(
    input: string,
    filters: Omit<Extract<SearchFilters, { type: 'proposal' }>, 'type'>,
    range: { offset: number; size: number },
  ) {
    return searchGovernance(
      this.chain,
      input,
      { ...filters, type: 'proposal' },
      range,
    );
  }

  /**
   * Fetch only the requested actions, keyed by `<tx hash>#<index>`, in batches
   * of at most 100 unique IDs. Unknown or malformed IDs are simply absent.
   */
  async byIds(refs: readonly string[]): Promise<Map<string, GatewayAction>> {
    const ids = [...new Set(refs.flatMap((ref) => canonicalRef(ref) ?? []))];
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += PAGE)
      batches.push(ids.slice(i, i + PAGE));
    const answers = await mapBounded(batches, (batch) =>
      this.readActionBatch(batch),
    );
    return new Map(answers.flatMap(({ byRef }) => [...byRef]));
  }

  /** A single action and the indexed point of the same gateway response. */
  async findWithPoint(input: string): Promise<ActionWithPoint | null> {
    const ref = canonicalRef(input);
    if (!ref) return null;
    const { byRef, ...point } = await this.readActionBatch([ref]);
    const action = byRef.get(ref);
    return action ? { action, ...point } : null;
  }

  /** The open actions as the gateway has them now; never served from a cache. */
  async openActions(): Promise<GatewayAction[]> {
    return (await this.list({ status: 'voting_open' })).actions;
  }

  /**
   * Every action matching `filter`, for views that summarise the whole
   * history; anything keyed by action uses `byIds`. Nothing is kept in this
   * process: the answer is shared through the chain cache for
   * `ACTION_LIST_TTL_SECONDS`, and concurrent requests share one walk.
   */
  listActions(filter: ActionListFilter = {}): Promise<ActionList> {
    const query: Record<string, string> = filter.type
      ? { type: filter.type }
      : {};
    const key = `actions:${filter.type ?? 'all'}`;
    const inFlight = this.listing.get(key);
    if (inFlight !== undefined) return inFlight;
    const pending = this.sharedList(key, query).finally(() =>
      this.listing.delete(key),
    );
    this.listing.set(key, pending);
    return pending;
  }

  private async sharedList(
    key: string,
    query: Record<string, string>,
  ): Promise<ActionList> {
    const cached = await this.cached<ActionList>(key);
    if (cached) return cached;
    const value = await this.list(query);
    await this.store(key, value, ACTION_LIST_TTL_SECONDS);
    return value;
  }

  /**
   * How many actions return their deposit to `address`: the total of a
   * one-row `proposals?return_address=` page, shared through the chain cache
   * for `ACTION_LIST_TTL_SECONDS` like the action list. Null while the gateway
   * does not support the filter (it rejects unknown parameters with a 400), so
   * the caller can count from the action list instead.
   */
  async returnAddressCount(address: string): Promise<number | null> {
    if (Date.now() < this.returnFilterUnsupportedUntil) return null;
    const key = `return-count:${address}`;
    const cached = await this.cached<{ total: number }>(key);
    if (cached) return cached.total;
    const request = { return_address: address, page: 1, limit: 1 };
    try {
      const answer = await this.chain.readGatewayGovernance(
        'proposals',
        request,
        AbortSignal.timeout(BROWSE_TIMEOUT_MS),
      );
      const { data, pagination } = proposalPage.parse(answer);
      if (
        !matchesNumberedPage(pagination, request, data.length) ||
        data.some((row) => row.return_address !== address)
      )
        throw unavailable('unexpected return-address page');
      await this.store(
        key,
        { total: pagination.total },
        ACTION_LIST_TTL_SECONDS,
      );
      return pagination.total;
    } catch (error) {
      if (
        error instanceof GatewayGovernanceUnavailable &&
        error.status === 400
      ) {
        // Requests already in flight see the window and stay quiet: one warning per window.
        if (Date.now() >= this.returnFilterUnsupportedUntil)
          this.logger.warn(
            `The gateway rejected the proposals return_address filter; shared return-address counts read the action list for ${RETURN_FILTER_RETRY_MS / 60_000} minutes.`,
          );
        this.returnFilterUnsupportedUntil = Date.now() + RETURN_FILTER_RETRY_MS;
        return null;
      }
      if (error instanceof ServiceUnavailableException) throw error;
      throw unavailable(gatewayFailureReason(error));
    }
  }

  /** The gateway's indexed point, for a freshness label that reads no actions. */
  async point(): Promise<ActionPoint> {
    try {
      const { updatedAt, epoch } = await this.readTip();
      return { updatedAt, epoch };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw unavailable(gatewayFailureReason(error));
    }
  }

  private async list(query: Record<string, string>): Promise<ActionList> {
    try {
      const { rows, ...point } = await this.readPages(query);
      return { actions: rows, ...point };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw unavailable(gatewayFailureReason(error));
    }
  }

  private async readActionBatch(
    ids: string[],
  ): Promise<{ byRef: Map<string, GatewayAction> } & ActionPoint> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        'proposals',
        { ids: ids.join(',') },
      );
      if (answer.next_cursor !== null) throw unavailable('incomplete batch');
      const wanted = new Set(ids);
      const byRef = new Map<string, GatewayAction>();
      for (const row of z.array(actionRow).max(ids.length).parse(answer.data)) {
        const ref = actionRef(row);
        if (!wanted.delete(ref)) throw unavailable('unexpected batch action');
        byRef.set(ref, row);
      }
      return {
        byRef,
        updatedAt: new Date(answer.updated_at).toISOString(),
        epoch: answer.epoch,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw unavailable(gatewayFailureReason(error));
    }
  }

  /** Read-side only: IPFS may have the bytes even when db-sync has no document. */
  async anchor(action: GatewayAction): Promise<ActionAnchor> {
    let value: ActionAnchor = { state: null, document: null };
    try {
      value = await this.readAnchor(action);
    } catch (error) {
      this.logger.warn(
        `Action anchor unavailable (${gatewayFailureReason(error)})`,
      );
    }
    if (
      value.state === 'match' ||
      value.state === 'mismatch' ||
      !action.anchor_url?.startsWith('ipfs://') ||
      !action.anchor_hash
    )
      return value;
    const key = `ipfs:${anchorKey(action)}`;
    const pending = this.ipfsAnchors.get(key);
    if (pending !== undefined) return (await pending) ?? value;
    const cached = await this.cached<{ value: ActionAnchor | null }>(key);
    if (cached) return cached.value ?? value;
    const started = this.ipfsAnchors.get(key);
    if (started !== undefined) return (await started) ?? value;
    if (this.ipfsAnchors.size >= MAX_ACTIVE_IPFS_ANCHORS) return value;
    const read = this.readIpfsAnchor(
      key,
      action.anchor_url,
      action.anchor_hash,
    ).finally(() => this.ipfsAnchors.delete(key));
    this.ipfsAnchors.set(key, read);
    return (await read) ?? value;
  }

  private async readIpfsAnchor(
    key: string,
    url: string,
    hash: string,
  ): Promise<ActionAnchor | null> {
    let value: ActionAnchor | null = null;
    try {
      const bytes = await this.metadata.fetch(url, IPFS_ANCHOR_DEADLINE_MS);
      if (blake2bHex(bytes, undefined, 32) === hash) {
        const document: unknown = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        );
        if (
          document &&
          typeof document === 'object' &&
          !Array.isArray(document)
        )
          value = { state: 'match', document };
      }
    } catch {
      // An unreachable IPFS gateway must not fail the whole list or detail page.
    }
    if (!value)
      this.logger.debug('Could not recover a verified IPFS action anchor');
    await this.store(
      key,
      { value },
      value ? IPFS_ANCHOR_TTL_SECONDS : ANCHOR_RETRY_MS / 1000,
    );
    return value;
  }

  /**
   * The anchor document, throwing when the gateway cannot answer, for a decision
   * that must not read an outage as "no document" (an irreversible publish).
   */
  anchorOrThrow(action: GatewayAction): Promise<ActionAnchor> {
    return this.readAnchor(action);
  }

  /**
   * The anchor as already known, without asking the gateway: searches read every
   * action, so they must never turn into one gateway request per action.
   */
  async knownAnchor(action: GatewayAction): Promise<ActionAnchor> {
    return (
      (await this.knownAnchorOrNull(action)) ?? { state: null, document: null }
    );
  }

  private async knownAnchorOrNull(
    action: GatewayAction,
  ): Promise<ActionAnchor | null> {
    if (!action.anchor_hash || !action.anchor_url)
      return { state: null, document: null };
    const key = anchorKey(action);
    const cached = await this.cached<ActionAnchor>(key);
    if (cached) return cached;
    const pending = this.pendingAnchors.get(key);
    return pending && Date.now() < pending.until ? pending.value : null;
  }

  private async readAnchor(action: GatewayAction): Promise<ActionAnchor> {
    const known = await this.knownAnchorOrNull(action);
    if (known) return known;
    const key = anchorKey(action);
    const answer = await this.chain.readGatewayGovernance<unknown>(
      `anchors/${action.anchor_hash}`,
    );
    const rows = z.array(anchorRow).parse(answer.data);
    const found = rows.find((r) => r.url === action.anchor_url);
    let value: ActionAnchor = { state: null, document: null };
    if (found?.json_metadata != null && found.error == null)
      value = { state: 'match', document: found.json_metadata };
    else if (found?.error != null)
      value = {
        state: /hash mismatch/i.test(JSON.stringify(found.error))
          ? 'mismatch'
          : 'unreachable',
        document: null,
      };
    if (value.state === 'match' || value.state === 'mismatch')
      await this.store(key, value);
    else
      this.pendingAnchors.set(key, {
        until: Date.now() + ANCHOR_RETRY_MS,
        value,
      });
    return value;
  }

  async withdrawals(action: GatewayAction): Promise<ActionWithdrawal[]> {
    if (action.governance_type !== 'treasury_withdrawals') return [];
    const key = `withdrawals:${actionRef(action)}`;
    const memo = this.withdrawalMemo.get(key);
    if (memo) return memo;
    const cached = await this.cached<ActionWithdrawal[]>(key);
    if (cached) {
      this.withdrawalMemo.set(key, cached);
      return cached;
    }
    const rows: z.infer<typeof withdrawalRow>[] = [];
    for (let page = 1; ; page++) {
      const next = await this.chain.getProposalWithdrawals(
        action.tx_hash,
        action.cert_index,
        page,
        PAGE,
      );
      const parsed = z.array(withdrawalRow).safeParse(next);
      if (!parsed.success) throw unavailable('invalid withdrawal row');
      rows.push(...parsed.data);
      if (parsed.data.length < PAGE) break;
    }
    const value = rows
      .map(({ stake_address, amount }) => {
        const network = stake_address.startsWith('stake_test') ? 0 : 1;
        return {
          address: stake_address,
          amountLovelace: amount,
          isScript: rewardCredential(stake_address, network)?.kind === 'script',
        };
      })
      .sort((a, b) => (a.address < b.address ? -1 : 1));
    this.withdrawalMemo.set(key, value);
    await this.store(key, value);
    return value;
  }

  /** The action's on-chain body (`governance_description`). */
  async description(action: GatewayAction): Promise<unknown> {
    const key = `description:${actionRef(action)}`;
    const cached = await this.cached<{ value: unknown }>(key);
    if (cached) return cached.value;
    const detail = (await this.chain.getProposal(
      action.tx_hash,
      action.cert_index,
    )) as { governance_description?: unknown } | null;
    const value = detail?.governance_description ?? null;
    await this.store(key, { value });
    return value;
  }

  /**
   * Start and end of each epoch, from the tip's epoch length; post-Shelley epochs
   * are equal. Without a tip the dates stay unknown (logged) and the rest of the
   * read still answers.
   */
  async epochBounds(
    epochs: number[],
  ): Promise<Map<number, { start: string; end: string }>> {
    const bounds = new Map<number, { start: string; end: string }>();
    if (!epochs.length) return bounds;
    let tip: Tip;
    try {
      tip = await this.readTip();
    } catch (error) {
      this.logger.warn(
        `Epoch dates unavailable (${gatewayFailureReason(error)})`,
      );
      return bounds;
    }
    for (const e of epochs) {
      const start =
        (tip.epoch_start_time + (e - tip.epoch) * tip.epoch_seconds) * 1000;
      bounds.set(e, {
        start: new Date(start).toISOString(),
        end: new Date(start + tip.epoch_seconds * 1000).toISOString(),
      });
    }
    return bounds;
  }

  private readTip() {
    if (this.tip && Date.now() < this.tip.until) return this.tip.value;
    const value = this.chain
      .readGatewayGovernance<unknown>('tip')
      .then((answer) => ({
        ...tipData.parse(answer.data),
        updatedAt: new Date(answer.updated_at).toISOString(),
        epoch: answer.epoch,
      }));
    this.tip = { until: Date.now() + TIP_MS, value };
    value.catch(() => (this.tip = undefined));
    return value;
  }

  private async readPages(
    query: Record<string, string | number>,
  ): Promise<{ rows: GatewayAction[]; updatedAt: string; epoch: number }> {
    const rows: GatewayAction[] = [];
    let after: string | null = null;
    let last: { updated_at: string; epoch: number } | undefined;
    const seen = new Set<string>();
    do {
      if (after !== null) {
        if (seen.has(after)) throw unavailable('repeated list cursor');
        seen.add(after);
      }
      const page = await this.chain.readGatewayGovernance<unknown>(
        'proposals',
        { limit: PAGE, order: 'asc', ...query, ...(after ? { after } : {}) },
      );
      rows.push(...z.array(actionRow).parse(page.data));
      last = page;
      after = page.next_cursor ?? null;
    } while (after);
    return {
      rows,
      updatedAt: new Date(last.updated_at).toISOString(),
      epoch: last.epoch,
    };
  }

  private async cached<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch {
      return null;
    }
  }

  private async store(
    key: string,
    value: unknown,
    ttlSeconds?: number,
  ): Promise<void> {
    try {
      await this.cache.set(key, value, ttlSeconds);
    } catch {
      return;
    }
  }
}
