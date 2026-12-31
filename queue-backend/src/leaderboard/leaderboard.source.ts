import { z } from 'zod';
import { outboundFetch } from '../common/http/shared/http-client';

const FILES =
  'https://raw.githubusercontent.com/cardano-foundation/cardano-org/staging/src/data';
const DAY = 86_400_000;

/** The two periods the leaderboard shows, in days. */
export type Days = 30 | 365;
export const PERIODS: { days: Days; file: string }[] = [
  { days: 30, file: 'tx-stats.json' },
  { days: 365, file: 'tx-stats-73epochs.json' },
];

const count = z.int().positive();
const time = z.iso.datetime({ local: true, offset: true });
const statsFile = z.object({
  metadata: z.object({
    generated: z.iso.date(),
    reportingWindow: z.object({ start: time, end: time }),
  }),
  appStats: z
    .array(
      z.object({
        label: z.string().trim().min(1),
        displayName: z.string().trim().min(1),
        txCount: count,
      }),
    )
    .min(1)
    .refine((apps) => new Set(apps.map((a) => a.label)).size === apps.length, {
      error: 'an app is listed twice',
    }),
  metadataLabelStats: z.array(
    z.object({
      label: z.int().nonnegative(),
      txCount: count,
      verified: z.boolean(),
    }),
  ),
});

export type AppFigures = {
  label: string;
  name: string;
  transactions: number;
  rank: number;
};
export type Snapshot = { days: Days; generatedOn: string; apps: AppFigures[] };

/** Transaction messages, which the page leaves out until a visitor asks for them. */
const MESSAGES = 674;
/** Labels of one standard. The page shows each group as one row, with its highest count. */
const GROUPS = new Map([
  [61284, 'catalyst'],
  [61285, 'catalyst'],
  [61286, 'catalyst'],
  [87, 'milkomeda'],
  [88, 'milkomeda'],
]);

/**
 * The rank as cardano.org's leaderboard page shows it: apps and verified on-chain standards
 * in one list. Keep it the same as `unifiedData` in their `src/pages/apps/leaderboard.js`.
 */
function rankApps({
  appStats,
  metadataLabelStats,
}: z.infer<typeof statsFile>): AppFigures[] {
  const standards = new Map<string | number, number>();
  for (const { label, txCount, verified } of metadataLabelStats) {
    if (!verified || label === MESSAGES) continue;
    const row = GROUPS.get(label) ?? label;
    standards.set(row, Math.max(standards.get(row) ?? 0, txCount));
  }
  // The sort keeps the order of equal counts: apps in file order, then standards.
  const rows: { app?: (typeof appStats)[number]; txCount: number }[] = [
    ...appStats.map((app) => ({ app, txCount: app.txCount })),
    ...[...standards.values()].map((txCount) => ({ txCount })),
  ];
  rows.sort((a, b) => b.txCount - a.txCount);
  const ranked: AppFigures[] = [];
  for (const [index, { app, txCount }] of rows.entries())
    if (app)
      ranked.push({
        label: app.label,
        name: app.displayName,
        transactions: txCount,
        rank: index + 1,
      });
  return ranked;
}

/** Refuses a file that is not what the leaderboard is known to use. */
export function parseStats(value: unknown, days: Days, now: Date): Snapshot {
  const parsed = statsFile.safeParse(value);
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  const file = parsed.data;
  const { generated, reportingWindow } = file.metadata;
  const { start, end } = reportingWindow;
  const covered = Math.round((Date.parse(end) - Date.parse(start)) / DAY);
  if (covered !== days)
    throw new Error(`it covers ${covered} days, not ${days}`);
  // A date in the future would stay the latest one until that day.
  if (Date.parse(generated) > now.valueOf() + DAY)
    throw new Error(`it is dated ${generated}`);
  return { days, generatedOn: generated, apps: rankApps(file) };
}

export async function readStats(
  { days, file }: (typeof PERIODS)[number],
  now: Date,
): Promise<Snapshot> {
  const response = await outboundFetch(`${FILES}/${file}`, {
    upstream: 'github-raw',
    cache: { bypass: true },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return parseStats(await response.json(), days, now);
}
