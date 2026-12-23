import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RuntimeConfigStore,
  revisionHash,
  type SourceError,
  type StoredRuntimeConfig,
} from './runtime-config.store';
import {
  baselineIn,
  divergentFromBaseline,
  isRuntimeNetwork,
  publicRuntimeOverrides,
  publicRuntimeSettingIds,
  resolveRuntimeSetting,
  runtimeSetting,
  runtimeStatus,
  validateRuntimeRevision,
  RUNTIME_CONFIG_SCHEMA,
  type PublicRuntimeConfig,
  type RuntimeConfigRevision,
  type RuntimeNetwork,
  type BackendRuntimeSettingId,
  type RuntimeResolution,
  type RuntimeSettingId,
} from './runtime-settings.contract';
import { outboundFetch } from '../../common/http/shared/http-client';

const SOURCE_TIMEOUT_MS = 3_000;
const MAX_SOURCE_BYTES = 64 * 1024;

/** Reads at most `limit` bytes of a body; null when it is larger. */
async function readCapped(
  response: Response,
  limit: number,
): Promise<string | null> {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const seconds = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export interface RuntimeConfigHealth {
  status: PublicRuntimeConfig['status'];
  environment: RuntimeNetwork;
  revision: number | null;
  ageSeconds: number | null;
  sourceConfigured: boolean;
  lastError: SourceError | null;
  divergentFromBaseline: RuntimeSettingId[];
}

/**
 * Serves validated runtime settings (#727). The private CMS is the editing
 * surface, never a request dependency: requests read an in-memory snapshot
 * that a background refresh replaces from the CMS and the database.
 */
@Injectable()
export class RuntimeConfigService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(RuntimeConfigService.name);
  private readonly network: RuntimeNetwork;
  private readonly sourceUrl: string | undefined;
  private readonly token: string | undefined;
  private readonly pollMs: number;
  private readonly staleAfterMs: number;
  private readonly failSafeAfterMs: number;
  private readonly env: Readonly<Record<string, string | undefined>>;

  private revision: RuntimeConfigRevision | null = null;
  private neverPublished = false;
  private ageMsAtLoad: number | null = null;
  private loadedAt = 0;
  private lastError: SourceError | null = null;
  private reportedError: SourceError | null = null;
  private timer: NodeJS.Timeout | undefined;
  private inFlight: Promise<void> | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly store: RuntimeConfigStore,
  ) {
    const network = config.get<string>('CARDANO_NETWORK');
    if (!isRuntimeNetwork(network))
      throw new Error('CARDANO_NETWORK must be preview or mainnet');
    this.network = network;
    this.sourceUrl =
      config.get<string>('RUNTIME_CONFIG_SOURCE_URL') || undefined;
    this.token = config.get<string>('RUNTIME_CONFIG_READ_TOKEN') || undefined;
    this.pollMs = seconds(config.get('RUNTIME_CONFIG_POLL_SECONDS'), 15) * 1000;
    this.staleAfterMs =
      seconds(config.get('RUNTIME_CONFIG_STALE_SECONDS'), 120) * 1000;
    this.failSafeAfterMs =
      seconds(config.get('RUNTIME_CONFIG_FAIL_SAFE_SECONDS'), 600) * 1000;
    this.env = new Proxy(
      {},
      { get: (_target, key) => config.get<string>(String(key)) },
    );
  }

  get sourceConfigured(): boolean {
    return this.sourceUrl !== undefined && this.token !== undefined;
  }

  onApplicationBootstrap() {
    if (!this.sourceConfigured) return;
    // Boot never waits for the CMS or the database.
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.pollMs);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /**
   * Effective value on this replica. Only settings whose baseline is in the
   * backend env; frontend-only settings resolve in the frontend.
   */
  isEnabled(id: BackendRuntimeSettingId): boolean {
    const setting = runtimeSetting(id);
    if (!setting || !baselineIn(setting, 'backend')) return false;
    return resolveRuntimeSetting(
      setting,
      this.resolution(),
      this.env,
      this.network,
    );
  }

  publicConfig(): PublicRuntimeConfig {
    return {
      schema: RUNTIME_CONFIG_SCHEMA,
      revision: this.revision?.revision ?? null,
      status: runtimeStatus(this.resolution()),
      overrides: {
        ...publicRuntimeOverrides(this.revision, this.network),
        ...this.backendPublicDecisions(),
      },
    };
  }

  /**
   * A public setting with a backend baseline gates both a page and an API,
   * so project the effective decision: both readers must agree, even when a
   * revision inherits the baseline.
   */
  private backendPublicDecisions(): PublicRuntimeConfig['overrides'] {
    const decisions: PublicRuntimeConfig['overrides'] = {};
    for (const id of publicRuntimeSettingIds) {
      const setting = runtimeSetting(id);
      if (setting && baselineIn(setting, 'backend'))
        decisions[id] = this.isEnabled(id as BackendRuntimeSettingId);
    }
    return decisions;
  }

  health(): RuntimeConfigHealth {
    const resolution = this.resolution();
    return {
      status: runtimeStatus(resolution),
      environment: this.network,
      revision: this.revision?.revision ?? null,
      ageSeconds:
        resolution.ageMs === null ? null : Math.floor(resolution.ageMs / 1000),
      sourceConfigured: this.sourceConfigured,
      lastError: this.lastError,
      divergentFromBaseline: divergentFromBaseline(
        this.revision,
        this.env,
        this.network,
        'backend',
      ),
    };
  }

  /** One refresh at a time per replica; overlapping ticks share it. */
  refresh(): Promise<void> {
    this.inFlight ??= this.sync().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private resolution(): RuntimeResolution {
    return {
      revision: this.revision,
      neverPublished: this.neverPublished,
      ageMs:
        this.ageMsAtLoad === null
          ? null
          : this.ageMsAtLoad + (Date.now() - this.loadedAt),
      staleAfterMs: this.staleAfterMs,
      failSafeAfterMs: this.failSafeAfterMs,
      sourceConfigured: this.sourceConfigured,
    };
  }

  private apply(stored: StoredRuntimeConfig) {
    this.revision = stored.revision;
    this.neverPublished = stored.neverPublished;
    this.ageMsAtLoad = stored.ageMs;
    this.loadedAt = Date.now();
  }

  /** A source reporting nothing after revisions were stored has lost history. */
  private async recordFetched(
    current: RuntimeConfigRevision | null,
  ): Promise<'recorded' | 'conflict' | 'regressed'> {
    if (current) return this.store.record(current);
    const stored = await this.store.load(this.network);
    return stored.neverPublished ? 'recorded' : 'regressed';
  }

  private conflictsWithHeld(candidate: RuntimeConfigRevision | null): boolean {
    return (
      candidate !== null &&
      this.revision !== null &&
      candidate.revision === this.revision.revision &&
      revisionHash(candidate) !== revisionHash(this.revision)
    );
  }

  private async sync() {
    // A fresh replica serves the stored last-known-good revision before it
    // waits on the CMS, so a slow or down CMS never exposes bare env values.
    if (this.loadedAt === 0) {
      try {
        const stored = await this.store.load(this.network);
        this.apply(stored);
        this.lastError = stored.lastError;
      } catch {
        // Database unavailable too: the fetch below is the only source.
      }
    }
    const fetched = await this.fetchSource();
    let sourceError: SourceError | null =
      'error' in fetched ? fetched.error : null;
    try {
      if ('current' in fetched) {
        const outcome = await this.recordFetched(fetched.current);
        if (outcome === 'recorded')
          await this.store.confirm(
            this.network,
            fetched.current?.revision ?? null,
          );
        else sourceError = outcome;
      }
      if (sourceError) await this.store.fail(this.network, sourceError);
      const stored = await this.store.load(this.network);
      // A newer revision served while the database was down is not replaced
      // by an older stored one; it is recorded on the next successful fetch.
      const heldNewer =
        this.revision !== null &&
        this.revision.revision > (stored.revision?.revision ?? 0);
      if (this.conflictsWithHeld(stored.revision)) sourceError ??= 'conflict';
      else if (!heldNewer) this.apply(stored);
      this.lastError = sourceError ?? stored.lastError;
    } catch {
      // Database unavailable: keep serving the last snapshot this replica held.
      // A revision fetched now is still validated, so serve it if it is newer.
      this.lastError = sourceError ?? this.lastError;
      if (
        'current' in fetched &&
        fetched.current &&
        fetched.current.revision >= (this.revision?.revision ?? 0)
      ) {
        this.revision = fetched.current;
        this.neverPublished = false;
        this.ageMsAtLoad = 0;
        this.loadedAt = Date.now();
      }
    }
    // Log transitions only; a persistent failure must not log every poll.
    if (sourceError !== this.reportedError && sourceError !== null)
      this.logger.warn(`Runtime config source ${sourceError}`);
    else if (sourceError === null && this.reportedError !== null)
      this.logger.log('Runtime config source recovered');
    this.reportedError = sourceError;
  }

  private async fetchSource(): Promise<
    { current: RuntimeConfigRevision | null } | { error: SourceError }
  > {
    let body: unknown;
    try {
      const response = await outboundFetch(this.sourceUrl, {
        upstream: 'runtime-config',
        headers: {
          authorization: `Bearer ${this.token}`,
          accept: 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
      });
      if (response.status === 401 || response.status === 403)
        return { error: 'rejected' };
      if (!response.ok) return { error: 'unreachable' };
      const text = await readCapped(response, MAX_SOURCE_BYTES);
      if (text === null) return { error: 'invalid' };
      body = JSON.parse(text);
    } catch (error) {
      return {
        error: error instanceof SyntaxError ? 'invalid' : 'unreachable',
      };
    }
    if (
      typeof body !== 'object' ||
      body === null ||
      !('current' in body) ||
      Object.keys(body).length !== 1
    )
      return { error: 'invalid' };
    const current = body.current;
    if (current === null) return { current: null };
    const result = validateRuntimeRevision(current, this.network);
    if (!result.ok) return { error: 'invalid' };
    if (this.conflictsWithHeld(result.revision)) return { error: 'conflict' };
    return { current: result.revision };
  }
}
