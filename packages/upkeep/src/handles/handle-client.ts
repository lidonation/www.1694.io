import { outboundFetch } from '../../../common/http/shared/http-client';
import { Address } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  HANDLE_ADDRESS,
  HandleFailure,
  HandleNetwork,
  HandleResult,
  handleNetworkId,
  handleRuntime,
} from './handle-contract';
import { HandleRequestQueue } from './handle-request-queue';

const TIMEOUT_MS = 750;
const BACKOFF_MS = 5000;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const HANDLE_NAME = /^[a-z0-9_.-]{1,28}(@[a-z0-9_.-]{1,15})?$/;
const handleName = z.string().regex(HANDLE_NAME);
const holderRecord = z
  .object({
    address: z.string().min(1),
    default_handle: handleName.nullish(),
    total_handles: z.number().int().nonnegative().optional(),
  })
  .refine(
    (value) =>
      typeof value.default_handle === 'string' || value.total_handles === 0,
  );
const handleRecord = z.object({
  name: handleName,
  holder: z.string().min(1),
  handle_type: z.enum(['handle', 'nft_subhandle', 'virtual_subhandle']),
  updated_slot_number: z.number().int().nonnegative().optional(),
  drep: z.unknown().optional(),
});
const drepSubhandles = z.array(handleRecord);
const DREP_FEED_PATH = '/handles/drep/subhandles';
const MAX_DREP_PAGES = 100;
const MAX_DREP_ROWS = 10_000;

function nextDrepPage(response: Response, current: URL): URL | undefined {
  const header = response.headers.get('Link');
  if (!header) return;
  let next: URL | undefined;
  for (const link of header.split(/,(?=\s*<)/)) {
    const entry = /^\s*<([^>]*)>(.*)$/.exec(link);
    if (!entry) throw new Error('Invalid Link header');
    // Consume every parameter: skipping a malformed relation can publish a partial feed.
    const params = entry[2].trim();
    const parameter =
      /;\s*([\w*-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s",]+))\s*/y;
    let relation: string | undefined;
    while (parameter.lastIndex < params.length) {
      const match = parameter.exec(params);
      if (!match) throw new Error('Invalid Link parameter');
      if (match[1].toLowerCase() !== 'rel') continue;
      if (relation !== undefined) throw new Error('Duplicate Link relation');
      relation = (match[2] ?? match[3]).replace(/\\(.)/g, '$1').toLowerCase();
    }
    if (!relation?.trim()) throw new Error('Missing Link relation');
    if (!relation.split(/\s+/).includes('next')) continue;
    if (next) throw new Error('Multiple DRep feed continuations');
    next = new URL(entry[1], current);
    if (
      next.origin !== current.origin ||
      next.pathname !== DREP_FEED_PATH ||
      next.username ||
      next.password ||
      next.hash
    )
      throw new Error('Invalid DRep feed continuation');
  }
  return next;
}

type Outcome = HandleFailure | 'found' | 'not_found';
type Counters = Partial<Record<Outcome, number>>;

function retryAfter(value: string | null): number {
  if (!value) return BACKOFF_MS;
  const delay = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  if (Number.isNaN(delay)) return BACKOFF_MS;
  // Allow long provider cooldowns without passing out-of-range numbers to Redis.
  return Math.min(365 * 24 * 60 * 60 * 1000, Math.max(1000, delay));
}

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty Handle response');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode()) as unknown;
    bytes += value.byteLength;
    if (bytes > MAX_JSON_BYTES) {
      void reader.cancel().catch(() => undefined);
      throw new Error('Handle response exceeded size limit');
    }
    text += decoder.decode(value, { stream: true });
  }
}

@Injectable()
export class HandleClient implements OnModuleInit, OnModuleDestroy {
  private readonly network?: HandleNetwork;
  private readonly origin?: string;
  private readonly enabled: boolean;
  private readonly logger = new Logger(HandleClient.name);
  private readonly counters: Counters = {};
  private interval?: ReturnType<typeof setInterval>;
  private lastReported: Counters = {};
  private localCooldownUntil = 0;

  constructor(
    config: ConfigService,
    private readonly queue: HandleRequestQueue,
  ) {
    ({
      enabled: this.enabled,
      network: this.network,
      origin: this.origin,
    } = handleRuntime(config));
  }

  onModuleInit() {
    if (!this.enabled || !this.network) return;
    this.interval = setInterval(() => {
      const deltas: Counters = {};
      for (const outcome of Object.keys(this.counters) as Outcome[]) {
        const delta =
          (this.counters[outcome] ?? 0) - (this.lastReported[outcome] ?? 0);
        if (delta) deltas[outcome] = delta;
      }
      if (Object.keys(deltas).length) {
        this.logger.log({
          event: 'ada_handle_client',
          network: this.network,
          outcomes: deltas,
        });
        this.lastReported = this.snapshotMetrics();
      }
    }, 60_000).unref();
  }

  onModuleDestroy() {
    if (this.interval) clearInterval(this.interval);
  }

  snapshotMetrics(): Counters {
    return { ...this.counters };
  }

  getHolder(
    address: string,
  ): Promise<HandleResult<z.infer<typeof holderRecord>>> {
    if (!this.validAddress(address))
      return Promise.resolve(this.unavailable('invalid_identifier'));
    return this.request(
      `/holders/${encodeURIComponent(address)}`,
      holderRecord.refine((value) => value.address === address),
    );
  }

  getHandle(
    input: string,
  ): Promise<HandleResult<z.infer<typeof handleRecord>>> {
    const name = input.toLowerCase().replace(/^\$/, '');
    if (!HANDLE_NAME.test(name) || name === '.' || name === '..') {
      return Promise.resolve(this.unavailable('invalid_identifier'));
    }
    return this.request(
      `/handles/${encodeURIComponent(name)}`,
      handleRecord.refine((value) => value.name === name),
    );
  }

  async getDrepSubhandles(): Promise<
    HandleResult<z.infer<typeof drepSubhandles>>
  > {
    if (!this.enabled || !this.origin) return this.unavailable('disabled');
    let url = new URL(DREP_FEED_PATH, this.origin);
    const seen = new Set<string>();
    const rows: z.infer<typeof drepSubhandles> = [];
    while (seen.size < MAX_DREP_PAGES && !seen.has(url.href)) {
      seen.add(url.href);
      const page = await this.request(
        url.pathname + url.search,
        drepSubhandles,
        (response) => nextDrepPage(response, url),
      );
      if (page.kind !== 'found') {
        return page.kind === 'not_found' ? this.unavailable('upstream') : page;
      }
      if (rows.length + page.value.data.length > MAX_DREP_ROWS)
        return this.unavailable('malformed');
      rows.push(...page.value.data);
      if (!page.value.metadata) return { kind: 'found', value: rows };
      url = page.value.metadata;
    }
    return this.unavailable('malformed');
  }

  private validAddress(value: string): boolean {
    if (!this.network || !HANDLE_ADDRESS.test(value)) return false;
    try {
      const address = Address.from_bech32(value);
      try {
        return (
          address.network_id() === handleNetworkId(this.network) &&
          address.to_bech32() === value
        );
      } finally {
        address.free();
      }
    } catch {
      return false;
    }
  }

  private count(outcome: Outcome) {
    this.counters[outcome] = (this.counters[outcome] ?? 0) + 1;
  }

  private unavailable(reason: HandleFailure): {
    kind: 'unavailable';
    reason: HandleFailure;
  } {
    this.count(reason);
    return { kind: 'unavailable', reason };
  }

  private request<T>(
    path: string,
    schema: z.ZodType<T>,
  ): Promise<HandleResult<T>>;
  private request<T, M>(
    path: string,
    schema: z.ZodType<T>,
    readMetadata: (response: Response) => M,
  ): Promise<HandleResult<{ data: T; metadata: M }>>;
  private async request<T, M>(
    path: string,
    schema: z.ZodType<T>,
    readMetadata?: (response: Response) => M,
  ): Promise<HandleResult<T | { data: T; metadata: M }>> {
    if (!this.enabled || !this.origin) return this.unavailable('disabled');
    if (performance.now() < this.localCooldownUntil)
      return this.unavailable('busy');
    try {
      if (!(await this.queue.acquire())) return this.unavailable('busy');
    } catch {
      return this.unavailable('queue_unavailable');
    }
    if (performance.now() < this.localCooldownUntil)
      return this.unavailable('busy');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await outboundFetch(`${this.origin}${path}`, {
        upstream: 'handles',
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => undefined);
        if (response.status === 202 || response.status === 429) {
          const delay = retryAfter(response.headers.get('Retry-After'));
          this.localCooldownUntil = Math.max(
            this.localCooldownUntil,
            performance.now() + delay,
          );
          try {
            await this.queue.backoff(delay);
          } catch {
            this.count('queue_unavailable');
          }
          return this.unavailable(
            response.status === 202 ? 'catching_up' : 'rate_limited',
          );
        }
        if (response.status === 404) {
          this.count('not_found');
          return { kind: 'not_found' };
        }
        return this.unavailable('upstream');
      }
      try {
        const result = schema.safeParse(await readJson(response));
        if (!result.success) return this.unavailable('malformed');
        const value = readMetadata
          ? { data: result.data, metadata: readMetadata(response) }
          : result.data;
        this.count('found');
        return { kind: 'found', value };
      } catch {
        return this.unavailable(
          controller.signal.aborted ? 'timeout' : 'malformed',
        );
      }
    } catch {
      return this.unavailable(
        controller.signal.aborted ? 'timeout' : 'upstream',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
