import { z } from 'zod';
import { BUILDER_DAO_GROUP, BUILDER_DAO_ROUNDS } from '@/lib/fundingGroups';
import type { CycleSummaryBase } from './cycleSummary.types';
import {
  amount,
  available,
  comparison,
  count,
  figure,
  returns,
} from './cycleSummary.schema';

const schema = z.object({
  group: z.string().min(1),
  cycle: z.string().min(1),
  series: z.object({
    onChain: figure(z.object({ linked: count, notLinked: count })).optional(),
    steps: z
      .array(z.object({ key: z.string(), count: available(count) }))
      .optional(),
    awardedAndDistributed: z
      .array(
        z.object({
          round: z.string(),
          amounts: available(
            z.object({ awarded: amount, distributed: amount }),
          ),
        }),
      )
      .optional(),
    withdrawalsByMonth: available(
      z.array(
        z.object({
          month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
          amount,
        }),
      ),
    ).optional(),
    returnedToTreasury: available(returns).optional(),
    byScope: available(
      z.array(
        z.object({ label: z.string(), awarded: amount, returned: amount }),
      ),
    ).optional(),
    releases: available(
      z.array(z.object({ label: z.string(), amount, withdrawn: z.boolean() })),
    ).optional(),
    plannedSplit: available(
      z.array(z.object({ label: z.string(), amount })),
    ).optional(),
  }),
  bySource: z.array(comparison),
});
export type CycleFigures = CycleSummaryBase;
export const cycleFiguresSchema = schema as z.ZodType<CycleFigures>;
export type CycleFiguresSeed = {
  summary: CycleFigures;
  rounds: (CycleFigures | null)[];
};

/** Reads one group/cycle summary response; callers own transport and caching. */
export type SummaryReader = (group: string, cycle: string) => Promise<unknown>;

export async function readCycleFigures(
  group: string,
  cycle: string,
  read: SummaryReader,
): Promise<CycleFiguresSeed> {
  const scoped = async (slug: string) => {
    const result = cycleFiguresSchema.parse(await read(group, slug));
    if (result.group !== group || result.cycle !== slug)
      throw new Error('Cycle figures scope mismatch');
    return result;
  };
  const reads = new Map<string, Promise<CycleFigures>>();
  const once = (slug: string) => {
    if (!reads.has(slug)) reads.set(slug, scoped(slug));
    return reads.get(slug)!;
  };
  const summary = once(cycle);
  const rounds =
    group === BUILDER_DAO_GROUP
      ? BUILDER_DAO_ROUNDS.map((slug) => once(slug).catch(() => null))
      : [];
  return { summary: await summary, rounds: await Promise.all(rounds) };
}
