import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { HttpService } from '@nestjs/axios';
import {
  Inject,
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
import { gatewayEnvelope } from '../blockfrost/gateway-governance';
import { RequestBudget } from '../blockfrost/request-budget';
import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import { nonNegativeIntLike } from '../common/validation/primitives';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import {
  canonicalActionId,
  resolveActionId,
} from '../proposals/proposal-votes.service';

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

const amount = z
  .string()
  .refine(
    (value) =>
      /^(?:0|[1-9][0-9]{0,16})$/.test(value) &&
      BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE,
  );
const snapshotEpoch = z.number().int().min(0).max(MAX_EPOCH);

const historyResponseSchema = z.object({
  source: z.literal('dbsync'),
  unit: z.literal('lovelace'),
  epochs: z
    .array(
      z.object({
        epoch: snapshotEpoch,
        voting_power_lovelace: amount,
      }),
    )
    .max(MAX_EPOCHS),
});

const networkPointSchema = z
  .object({
    epoch: snapshotEpoch,
    credentialed_drep_count: z.number().int().nonnegative(),
    credentialed_voting_power_lovelace: amount,
    always_abstain_lovelace: amount.nullable(),
    always_no_confidence_lovelace: amount.nullable(),
  })
  .refine((point) => {
    const amounts = [
      point.credentialed_voting_power_lovelace,
      point.always_abstain_lovelace,
      point.always_no_confidence_lovelace,
    ];
    // Zod can run object refinements after a failed field refinement.
    if (
      amounts.some(
        (value) => value !== null && !amount.safeParse(value).success,
      )
    )
      return false;
    const total = amounts.reduce(
      (sum, value) => sum + BigInt(value ?? '0'),
      0n,
    );
    return (
      (point.credentialed_drep_count > 0 ||
        point.credentialed_voting_power_lovelace === '0') &&
      total <= MAX_ADA_SUPPLY_LOVELACE
    );
  });
const networkResponseSchema = historyResponseSchema.extend({
  epochs: z.array(networkPointSchema).max(MAX_EPOCHS),
});

const turnoutQuery = z.strictObject({
  action: z.string().trim().min(1).max(128),
});
const turnoutResponse = z
  .object({
    source: z.literal('dbsync'),
    unit: z.literal('lovelace'),
    observation_epoch: snapshotEpoch,
    eligible_credentialed_lovelace: amount,
    participating_lovelace: amount,
    yes_lovelace: amount,
    no_lovelace: amount,
    explicit_abstain_lovelace: amount,
    non_voting_lovelace: amount,
    always_abstain_lovelace: amount.nullable(),
    always_no_confidence_lovelace: amount.nullable(),
  })
  .superRefine((point, ctx) => {
    const fields = [
      point.eligible_credentialed_lovelace,
      point.participating_lovelace,
      point.yes_lovelace,
      point.no_lovelace,
      point.explicit_abstain_lovelace,
      point.non_voting_lovelace,
      point.always_abstain_lovelace ?? '0',
      point.always_no_confidence_lovelace ?? '0',
    ];
    if (fields.some((field) => !amount.safeParse(field).success)) return;
    const [
      eligible,
      cast,
      yes,
      no,
      abstain,
      none,
      automaticAbstain,
      noConfidence,
    ] = fields.map(BigInt);
    if (
      eligible === 0n ||
      cast !== yes + no + abstain ||
      eligible !== cast + none ||
      eligible + automaticAbstain + noConfidence > MAX_ADA_SUPPLY_LOVELACE
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Inconsistent Treasury turnout amounts',
      });
    }
  });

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
    { expires: number; history: unknown }
  >();

  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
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

  private cached(key: string, now: number): unknown {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (entry.expires > now) return entry.history;
    this.cache.delete(key);
    return undefined;
  }

  private remember(key: string, history: unknown, now: number) {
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
    return this.read(
      `drep/${typedCredential(id)}`,
      period,
      historyResponseSchema,
    );
  }

  async getNetwork(period: VotingPowerPeriod) {
    return this.read('drep-summary', period, networkResponseSchema);
  }

  async getTreasuryTurnout(input: unknown) {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (
      (network !== 'preview' && network !== 'mainnet') ||
      !this.runtime.isEnabled('treasury-drep-turnout')
    )
      throw new NotFoundException();
    const parsed = turnoutQuery.safeParse(input);
    if (!parsed.success)
      throw new BadRequestException('Use one governance action ID');
    const reference = resolveActionId(parsed.data.action);
    const [hash, index] = reference.split('#');
    return this.readGateway(
      `proposals/${hash}/${index}/drep-turnout`,
      undefined,
      (data) => {
        const response = turnoutResponse.safeParse(data);
        return response.success
          ? { ...response.data, actionId: canonicalActionId(reference) }
          : undefined;
      },
      () =>
        new ServiceUnavailableException(
          'Treasury withdrawal turnout is unavailable',
        ),
    );
  }

  private read<T extends { epochs: { epoch: number }[] }>(
    path: string,
    period: VotingPowerPeriod,
    schema: z.ZodType<T>,
  ): Promise<T & VotingPowerPeriod> {
    return this.readGateway(`voting-power/${path}`, period, (data) => {
      const parsed = schema.safeParse(data);
      if (
        !parsed.success ||
        parsed.data.epochs.some(
          ({ epoch }, i, points) =>
            epoch < period.from ||
            epoch > period.to ||
            (i > 0 && epoch <= points[i - 1].epoch),
        )
      )
        return undefined;
      return { ...parsed.data, ...period };
    });
  }

  private async readGateway<T>(
    path: string,
    period: VotingPowerPeriod | undefined,
    decode: (data: unknown) => T | undefined,
    unavailableError = unavailable,
  ): Promise<T> {
    const key = period ? `${path}:${period.from}:${period.to}` : path;
    const hit = this.cached(key, Date.now());
    if (hit) return hit as T;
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
      throw unavailableError();

    let scope: string | undefined;
    this.activeReads++;
    try {
      scope = this.budget.scope();
      await this.budget.acquire(scope, false);
      const { data } = await firstValueFrom(
        this.http.get<unknown>(`${url.origin}/api/v0/governance/${path}`, {
          params: period,
          headers: { project_id: projectId },
          timeout: 2500,
          maxRedirects: 0,
          maxContentLength: 65536,
        }),
      );
      const envelope = gatewayEnvelope<Record<string, unknown> | unknown[]>(
        path,
        data,
        this.config.get<string>('CARDANO_NETWORK'),
      );
      const payload = period ? { epochs: envelope.data } : envelope.data;
      const result = decode({
        ...payload,
        source: envelope.source,
        unit: 'lovelace',
      });
      if (result === undefined) throw unavailableError();
      this.remember(key, result, Date.now());
      return result;
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (
        scope &&
        (status === 401 || status === 402 || status === 403 || status === 429)
      ) {
        await this.budget.failure(scope, error);
      }
      // An unavailable analytics read (503) must not freeze shared live reads.
      throw unavailableError();
    } finally {
      this.activeReads--;
    }
  }
}
