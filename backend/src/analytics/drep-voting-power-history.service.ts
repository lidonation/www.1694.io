import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { bech32 } from 'bech32';
import { firstValueFrom } from 'rxjs';
import { z } from 'zod';
import { RequestBudget } from '../blockfrost/request-budget';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { nonNegativeIntLike } from '../common/validation/primitives';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';

const MAX_EPOCHS = 30;
const MAX_EPOCH = 2_147_483_647;
const MAX_ACTIVE_READS = 2;
// Anonymous profile views spend the daily Cardano budget shared with live
// reads, so each instance caches answers and caps its own gateway reads.
const CACHE_TTL_MS = 10 * 60_000;
const MAX_CACHE_ENTRIES = 500;
const HOUR_MS = 60 * 60_000;
const DEFAULT_HOURLY_LIMIT = 120;
const MAX_HOURLY_LIMIT = 10_000;
const epoch = nonNegativeIntLike.pipe(z.number().max(MAX_EPOCH));
export const votingPowerPeriodSchema = z
  .strictObject({ from: epoch, to: epoch })
  .refine(({ from, to }) => from <= to && to - from < MAX_EPOCHS, {
    message: `Request between 1 and ${MAX_EPOCHS} epochs`,
  });
export type VotingPowerPeriod = z.output<typeof votingPowerPeriodSchema>;

const historyResponseSchema = z.object({
  source: z.literal('dbsync'),
  unit: z.literal('lovelace'),
  epochs: z
    .array(
      z.object({
        epoch: z.number().int().min(0).max(MAX_EPOCH),
        voting_power_lovelace: z
          .string()
          .refine(
            (amount) =>
              /^(?:0|[1-9][0-9]{0,16})$/.test(amount) &&
              BigInt(amount) <= MAX_ADA_SUPPLY_LOVELACE,
          ),
      }),
    )
    .max(MAX_EPOCHS),
});

type VotingPowerHistory = z.output<typeof historyResponseSchema> &
  VotingPowerPeriod;

function typedCredential(id: string): string {
  try {
    if (id.length > 90) throw new Error('Invalid identifier length');
    const canonical = snapshotDrepAlias(id);
    const { prefix, words } = bech32.decode(canonical);
    const bytes = bech32.fromWords(words);
    if (
      prefix === 'drep' &&
      bytes.length === 29 &&
      (bytes[0] === 0x22 || bytes[0] === 0x23)
    ) {
      return bech32.encode('drep', words);
    }
  } catch {
    // Invalid and unsupported credentials have the same client-facing result.
  }
  throw new BadRequestException('Use a DRep key or script credential');
}

function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    'DRep historical voting power is unavailable',
  );
}

@Injectable()
export class DRepVotingPowerHistoryService {
  private activeReads = 0;
  private readonly hourlyLimit: number;
  private hour = { start: 0, reads: 0 };
  private readonly cache = new Map<
    string,
    { expires: number; history: VotingPowerHistory }
  >();

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
    private readonly budget: RequestBudget,
  ) {
    const raw = String(
      config.get('DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT') ??
        DEFAULT_HOURLY_LIMIT,
    ).trim();
    if (!/^\d+$/.test(raw) || Number(raw) > MAX_HOURLY_LIMIT)
      throw new Error('Invalid DREP_VOTING_POWER_HISTORY_HOURLY_LIMIT');
    this.hourlyLimit = Number(raw);
  }

  private cached(key: string, now: number): VotingPowerHistory | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (entry.expires > now) return entry.history;
    this.cache.delete(key);
    return undefined;
  }

  private remember(key: string, history: VotingPowerHistory, now: number) {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const [oldest] = this.cache.keys();
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, { expires: now + CACHE_TTL_MS, history });
  }

  private takeHourlyRead(now: number): boolean {
    if (now - this.hour.start >= HOUR_MS) this.hour = { start: now, reads: 0 };
    if (this.hour.reads >= this.hourlyLimit) return false;
    this.hour.reads++;
    return true;
  }

  async get(id: string, period: VotingPowerPeriod) {
    if (
      this.config.get<string>('DREP_VOTING_POWER_HISTORY_ENABLED') !== 'true'
    ) {
      throw new NotFoundException();
    }
    const credential = typedCredential(id);
    const key = `${credential}:${period.from}:${period.to}`;
    const hit = this.cached(key, Date.now());
    if (hit) return hit;
    const url = URL.parse(
      this.config.get<string>('CARDANO_API_URL')?.trim() ?? '',
    );
    const projectId = this.config.get<string>('CARDANO_API_PROJECT_ID')?.trim();
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.pathname.replace(/\/+$/, '') !== '/api/v0' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !projectId ||
      this.activeReads >= MAX_ACTIVE_READS ||
      !this.takeHourlyRead(Date.now())
    )
      throw unavailable();

    let scope: string | undefined;
    this.activeReads++;
    try {
      scope = this.budget.scope('primary', projectId);
      await this.budget.acquire(scope, false);
      const { data } = await firstValueFrom(
        this.http.get<unknown>(
          `${url.origin}/api/v0/governance/voting-power/drep/${credential}`,
          {
            params: period,
            headers: { project_id: projectId },
            timeout: 2500,
            maxRedirects: 0,
            maxContentLength: 65536,
          },
        ),
      );
      const parsed = historyResponseSchema.safeParse(data);
      if (
        !parsed.success ||
        parsed.data.epochs.some(
          ({ epoch }, i, points) =>
            epoch < period.from ||
            epoch > period.to ||
            (i > 0 && epoch <= points[i - 1].epoch),
        )
      )
        throw unavailable();
      const history = { ...parsed.data, ...period };
      this.remember(key, history, Date.now());
      return history;
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (
        scope &&
        (status === 401 || status === 402 || status === 403 || status === 429)
      ) {
        await this.budget.failure(scope, error);
      }
      // An unavailable history range (503) must not freeze shared live reads.
      throw unavailable();
    } finally {
      this.activeReads--;
    }
  }
}
