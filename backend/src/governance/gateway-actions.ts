import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { rewardCredential } from '../entity-wallet-links/wallet-link-chain';
import { gatewayFailureReason } from './gateway-failure';
import {
  searchGovernance,
  type SearchFilters,
} from './gateway-governance-search';

/** Open actions change each epoch boundary; re-read them at most this often. */
export const ACTION_OPEN_REFRESH_MS = 60_000;
/** Closed actions never change; the whole list is re-read only this often. */
export const ACTION_FULL_RELOAD_MS = 15 * 60_000;
/** A lookup of an unknown action re-reads the open list at most this often. */
export const ACTION_LOOKUP_REFRESH_MS = 5_000;
/** An anchor db-sync has not fetched, or could not, is asked about again after this. */
export const ANCHOR_RETRY_MS = 10 * 60_000;
const TIP_MS = 60_000;
const PAGE = 100;
const WARM_CONCURRENCY = 4;
const READ_CONCURRENCY = 8;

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
type Tip = z.infer<typeof tipData> & { epoch: number };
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
export interface ActionSnapshot {
  actions: GatewayAction[];
  byRef: Map<string, GatewayAction>;
  /** The gateway's indexed point the list was read at. */
  updatedAt: string;
  epoch: number;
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
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += READ_CONCURRENCY)
    results.push(
      ...(await Promise.all(items.slice(i, i + READ_CONCURRENCY).map(read))),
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

function closedStatus(a: GatewayAction): string {
  if (a.enacted_epoch !== null) return 'enacted';
  if (a.ratified_epoch !== null) return 'ratified';
  if (a.dropped_epoch !== null) return 'dropped';
  if (a.expired_epoch !== null) return 'expired';
  return 'unknown';
}

const unavailable = (reason: string) =>
  new ServiceUnavailableException(
    `Governance actions are unavailable (${reason}).`,
  );

/**
 * Governance actions read from the Cardano gateway at request time. The list is
 * held in memory and refreshed on a schedule; anchor documents, withdrawals and
 * descriptions never change once on chain, so they are kept in the shared
 * cache. Nothing is written to the app database.
 */
@Injectable()
export class GatewayActions implements OnApplicationBootstrap {
  private readonly logger = new Logger(GatewayActions.name);
  private state?: ActionSnapshot;
  private fullAt = 0;
  private openAt = 0;
  private retryAt = 0;
  private inFlight?: Promise<ActionSnapshot>;
  /** Withdrawals never change once on chain; kept here so sorting never re-reads them. */
  private readonly withdrawalMemo = new Map<string, ActionWithdrawal[]>();
  private readonly pendingAnchors = new Map<
    string,
    { until: number; value: ActionAnchor }
  >();
  private tip?: {
    until: number;
    value: Promise<Tip>;
  };

  constructor(
    private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  onApplicationBootstrap() {
    void this.warm();
  }

  /** Fills the shared cache with every anchor and treasury withdrawal, in the background. */
  async warm(): Promise<void> {
    try {
      const { actions } = await this.snapshot();
      const queue = [...actions];
      await Promise.all(
        Array.from({ length: WARM_CONCURRENCY }, async () => {
          for (let action = queue.shift(); action; action = queue.shift()) {
            await this.readAnchor(action);
            await this.withdrawals(action);
          }
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Governance action cache warm-up stopped (${gatewayFailureReason(error)})`,
      );
    }
  }

  async snapshot(): Promise<ActionSnapshot> {
    const now = Date.now();
    if (now < this.retryAt) {
      if (this.state) return this.state;
      throw unavailable('retrying soon');
    }
    if (!this.state) return this.coalesce(() => this.loadAll());
    if (now - this.fullAt >= ACTION_FULL_RELOAD_MS)
      return this.coalesce(() => this.loadAll());
    if (now - this.openAt >= ACTION_OPEN_REFRESH_MS)
      return this.coalesce(() => this.loadOpen());
    return this.state;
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

  /** One action by `<tx hash>#<index>`; an unknown one may have been submitted since the last read. */
  async find(ref: string): Promise<GatewayAction | null> {
    const known = (await this.snapshot()).byRef.get(ref);
    if (known) return known;
    const now = Date.now();
    // A failing gateway is retried on its own schedule, never once per unknown lookup.
    if (now < this.retryAt || now - this.openAt < ACTION_LOOKUP_REFRESH_MS)
      return null;
    return (await this.coalesce(() => this.loadOpen())).byRef.get(ref) ?? null;
  }

  /** The anchor document db-sync fetched; a gateway failure leaves it unknown. */
  async anchor(action: GatewayAction): Promise<ActionAnchor> {
    try {
      return await this.readAnchor(action);
    } catch (error) {
      this.logger.warn(
        `Action anchor unavailable (${gatewayFailureReason(error)})`,
      );
      return { state: null, document: null };
    }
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
        epoch: answer.epoch,
      }));
    this.tip = { until: Date.now() + TIP_MS, value };
    value.catch(() => (this.tip = undefined));
    return value;
  }

  private coalesce(load: () => Promise<ActionSnapshot>) {
    this.inFlight ??= load().finally(() => (this.inFlight = undefined));
    return this.inFlight;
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

  private publish(
    actions: GatewayAction[],
    updatedAt: string,
    epoch: number,
  ): ActionSnapshot {
    this.state = {
      actions,
      byRef: new Map(actions.map((a) => [actionRef(a), a])),
      updatedAt,
      epoch,
    };
    return this.state;
  }

  private async loadAll(): Promise<ActionSnapshot> {
    try {
      const { rows, updatedAt, epoch } = await this.readPages({});
      this.fullAt = this.openAt = Date.now();
      return this.publish(rows, updatedAt, epoch);
    } catch (error) {
      return this.keepOrFail(error);
    }
  }

  /** Re-reads the open actions; one that left the open list is re-read on its own. */
  private async loadOpen(): Promise<ActionSnapshot> {
    const previous = this.state;
    if (!previous) return this.loadAll();
    try {
      const open = await this.readPages({ status: 'voting_open' });
      const openRefs = new Set(open.rows.map(actionRef));
      const leaving = previous.actions.filter(
        (a) => a.status === 'voting_open' && !openRefs.has(actionRef(a)),
      );
      const closed: GatewayAction[] = [];
      for (let i = 0; i < leaving.length; i += WARM_CONCURRENCY)
        closed.push(
          ...(await Promise.all(
            leaving.slice(i, i + WARM_CONCURRENCY).map(async (a) => {
              const detail = actionRow
                .partial()
                .parse(await this.chain.getProposal(a.tx_hash, a.cert_index));
              const updated: GatewayAction = {
                ...a,
                ratified_epoch: detail.ratified_epoch ?? a.ratified_epoch,
                enacted_epoch: detail.enacted_epoch ?? a.enacted_epoch,
                dropped_epoch: detail.dropped_epoch ?? a.dropped_epoch,
                expired_epoch: detail.expired_epoch ?? a.expired_epoch,
              };
              return { ...updated, status: closedStatus(updated) };
            }),
          )),
        );
      const replaced = new Map(
        [...open.rows, ...closed].map((a) => [actionRef(a), a]),
      );
      const actions = previous.actions.map(
        (a) => replaced.get(actionRef(a)) ?? a,
      );
      const known = new Set(previous.byRef.keys());
      actions.push(...open.rows.filter((a) => !known.has(actionRef(a))));
      this.openAt = Date.now();
      return this.publish(actions, open.updatedAt, open.epoch);
    } catch (error) {
      return this.keepOrFail(error);
    }
  }

  private keepOrFail(error: unknown): ActionSnapshot {
    const reason = gatewayFailureReason(error);
    this.logger.warn(`Governance action list unavailable (${reason})`);
    this.retryAt =
      Date.now() +
      (this.state ? ACTION_OPEN_REFRESH_MS : ACTION_LOOKUP_REFRESH_MS);
    if (this.state) return this.state;
    throw unavailable(reason);
  }

  private async cached<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch {
      return null;
    }
  }

  private async store(key: string, value: unknown): Promise<void> {
    try {
      await this.cache.set(key, value);
    } catch {
      return;
    }
  }
}
