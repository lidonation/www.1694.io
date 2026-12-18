import {
  Controller,
  Get,
  Inject,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  BlockfrostService,
  DREP_DIRECTORY_PAGE_SIZE,
} from '../blockfrost/blockfrost.service';
import { ZodValidationPipe } from '../common/validation';
import { mapBounded } from '../governance/gateway-actions';
import {
  getPinnedDRepPage,
  pinnedDirectoryKey,
  type PinnedDRepRow,
} from '../governance/pinned-drep-directory';
import { GatewayDRepDistribution } from './gateway-drep-distribution';
import { GatewayTreasury } from './gateway-treasury';

export const populationQuery = z
  .object({
    population: z.enum(['active', 'registered', 'compare']).optional(),
  })
  .strict();
type Member = Pick<
  PinnedDRepRow,
  'amount' | 'delegating_addresses' | 'voted_actions'
>;
const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);
// Round once, to the nearest lovelace. Never convert ledger amounts to doubles.
const rounded = (total: bigint, count: number) =>
  count
    ? ((total + BigInt(Math.floor(count / 2))) / BigInt(count)).toString()
    : null;
export function summarizePopulation(rows: Member[]) {
  const stake = rows
    .map((r) => BigInt(r.amount))
    .sort((a, b) => (a === b ? 0 : a > b ? -1 : 1));
  const count = rows.length;
  const total = sum(stake);
  const middle = stake.slice(
    Math.floor((count - 1) / 2),
    Math.floor(count / 2) + 1,
  );
  const top = (n: number) =>
    Number((sum(stake.slice(0, n)) * 1000000n + total / 2n) / total) / 10000;
  const everVoted = rows.filter((r) => r.voted_actions > 0).length;
  return {
    count,
    delegatedLovelace: total.toString(),
    meanLovelace: rounded(total, count),
    medianLovelace: rounded(sum(middle), middle.length),
    zeroStake: stake.filter((v) => v === 0n).length,
    delegatingAddresses: rows.reduce((n, r) => n + r.delegating_addresses, 0),
    everVoted,
    everVotedPercent: count ? (100 * everVoted) / count : null,
    concentration: total
      ? { top10: top(10), top25: top(25), top50: top(50), top100: top(100) }
      : null,
  };
}
function unavailable(): never {
  throw new ServiceUnavailableException(
    'A consistent DRep population snapshot is unavailable.',
  );
}
async function snapshot(gateway: BlockfrostService) {
  const read = async (page: number, token?: string) =>
    (await getPinnedDRepPage(gateway, {
      page,
      limit: DREP_DIRECTORY_PAGE_SIZE,
      registration: 'registered_or_retired',
      ...(token ? { snapshot: token } : {}),
    })) ?? unavailable();
  const first = await read(1);
  const { total, totalPages } = first.pagination;
  const { epoch, chainEpoch, updatedAt } = first.freshness;
  if (first.freshness.gatewayStale || totalPages > 100) return unavailable();
  const rest = await mapBounded(
    Array.from({ length: Math.max(0, totalPages - 1) }, (_, i) => i + 2),
    (page) => read(page, first.snapshot),
  );
  const keys = new Set<string>();
  const rows = [first, ...rest].flatMap((page) => {
    const f = page.freshness;
    if (
      page.snapshot !== first.snapshot ||
      f.gatewayStale ||
      f.epoch !== epoch ||
      f.chainEpoch !== chainEpoch ||
      f.updatedAt !== updatedAt ||
      page.pagination.total !== total ||
      page.pagination.totalPages !== totalPages
    )
      return unavailable();
    for (const row of page.rows) {
      keys.add(
        pinnedDirectoryKey({
          drepId: row.drep_id,
          hex: row.hex,
          hasScript: row.has_script,
        }),
      );
    }
    return page.rows;
  });
  if (rows.length !== total || keys.size !== total) return unavailable();
  const current = rows.filter((r) => r.registered);
  const retired = rows.filter((r) => r.retired);
  const registered = summarizePopulation(current);
  const active = summarizePopulation(current.filter((r) => r.active));
  return {
    chainEpoch,
    votingPowerEpoch: epoch,
    updatedAt,
    registered,
    active,
    retired: { count: retired.length },
    inactive: {
      count: registered.count - active.count,
      delegatedLovelace: (
        BigInt(registered.delegatedLovelace) - BigInt(active.delegatedLovelace)
      ).toString(),
      delegatingAddresses:
        registered.delegatingAddresses - active.delegatingAddresses,
    },
  };
}
@Controller('analytics/dreps/population')
export class DRepPopulationController {
  private cached?: Promise<Awaited<ReturnType<typeof snapshot>>>;
  private until = 0;
  constructor(
    @Inject(BlockfrostService) private readonly gateway: BlockfrostService,
    @Inject(GatewayTreasury)
    private readonly treasury: Pick<GatewayTreasury, 'tip'>,
    @Inject(GatewayDRepDistribution)
    private readonly distribution: Pick<GatewayDRepDistribution, 'read'>,
  ) {}

  @Get('indexed')
  async getIndexed() {
    const tip = await this.treasury.tip();
    if (tip === null) return unavailable();
    const point = (await this.distribution.read(Math.max(0, tip - 1), tip)).at(
      -1,
    );
    if (!point) return unavailable();
    return {
      epoch: point.epoch,
      activeInDistribution: point.active,
      registeredAtEpochStart: point.registered,
    };
  }

  @Get()
  async get(
    @Query(new ZodValidationPipe(populationQuery))
    { population = 'active' }: z.infer<typeof populationQuery>,
  ) {
    if (this.cached === undefined || Date.now() >= this.until) {
      this.until = Infinity;
      this.cached = snapshot(this.gateway).then(
        (result) => {
          this.until = Date.now() + 60000;
          return result;
        },
        () => {
          this.until = Date.now() + 5000;
          return unavailable();
        },
      );
    }
    const { active, registered, ...context } = await this.cached;
    return {
      ...context,
      population,
      populations: {
        ...(population !== 'registered' ? { active } : {}),
        ...(population !== 'active' ? { registered } : {}),
      },
    };
  }
}
