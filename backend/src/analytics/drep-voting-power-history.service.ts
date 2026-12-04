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
const epoch = nonNegativeIntLike.pipe(z.number().max(MAX_EPOCH));
export const votingPowerPeriodSchema = z
  .strictObject({ from: epoch, to: epoch })
  .refine(({ from, to }) => from <= to && to - from < MAX_EPOCHS, {
    message: 'Request between 1 and 30 epochs',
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

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
    private readonly budget: RequestBudget,
  ) {}

  async get(id: string, period: VotingPowerPeriod) {
    if (
      this.config.get<string>('DREP_VOTING_POWER_HISTORY_ENABLED') !== 'true'
    ) {
      throw new NotFoundException();
    }
    const credential = typedCredential(id);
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
      this.activeReads >= MAX_ACTIVE_READS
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
      return { ...parsed.data, ...period };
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
