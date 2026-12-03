import { z } from 'zod';
import type { CycleSummaryBase } from './cycleSummary.types';

const amount = z.string().regex(/^\d+$/);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const source = z.object({
  name: z.string().min(1),
  url: z.string(),
  readAt: date,
});
const available = <T extends z.ZodType>(value: T) =>
  z.object({ state: z.enum(['measured', 'reported']), source, value });
const missing = z.object({
  state: z.enum(['not published', 'not imported', 'failed']),
  source: source.nullable(),
  reason: z.string(),
});
const returns = z.object({
  amount,
  scanned: z.string(),
  transactions: z.array(
    z.object({ txId: z.string(), date: z.string(), amount }),
  ),
});
const schema = z.object({
  group: z.string().min(1),
  cycle: z.string().min(1),
  series: z.object({
    onChain: z
      .union([
        available(z.object({ linked: count, notLinked: count })),
        missing,
      ])
      .optional(),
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
  bySource: z.array(
    z.object({
      metric: z.string(),
      primary: z.union([available(z.union([amount, count])), missing]),
      reports: z.array(
        z.object({
          figure: available(
            z.union([z.number().nonnegative().finite(), z.string()]),
          ),
          difference: z.union([z.string(), z.number(), z.null()]),
        }),
      ),
      reportState: z.enum([
        'reported',
        'no figure from the group',
        'group does not report',
      ]),
    }),
  ),
});
export type CycleFigures = CycleSummaryBase;
export const cycleFiguresSchema = schema as z.ZodType<CycleFigures>;
export type CycleFiguresSeed = {
  summary: CycleFigures;
  rounds: (CycleFigures | null)[];
};
export const summaryPath = (group: string, cycle: string) =>
  `funding-groups/${encodeURIComponent(group)}/cycles/${encodeURIComponent(cycle)}/summary`;

export async function readCycleFigures(
  group: string,
  cycle: string,
  read: (path: string) => Promise<unknown>,
): Promise<CycleFiguresSeed> {
  const scoped = async (slug: string) => {
    const result = cycleFiguresSchema.parse(
      await read(summaryPath(group, slug)),
    );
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
    group === 'cardano-builder-dao'
      ? ['round-1', 'round-2'].map((slug) => once(slug).catch(() => null))
      : [];
  return { summary: await summary, rounds: await Promise.all(rounds) };
}
