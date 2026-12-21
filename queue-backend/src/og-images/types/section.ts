import { z } from 'zod';
import {
  adaValue,
  countValue,
  epochValue,
  figureSlot,
  ogFrame,
  row,
  spacer,
  tallyPercent,
  title,
  type OgFigure,
} from '../kit';
import { defineOgType } from '../og-type';

/**
 * Section page preview images (#801), drawn to the Penpot boards "OG —
 * Section — Home" and "OG — Section — Analytics": a fixed title over three
 * headline figures from the public metrics aggregate (`GET /misc/metrics`),
 * the same source the home page reads. Rendered once a day; the learn pages
 * use fixed artwork under `frontend/public/og/` instead and never queue.
 */

export const SECTION_OG = 'section';

export const SECTION_IDS = ['home', 'analytics'] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** Daily, just after midnight UTC, so every image carries that day's figures. */
export const SECTION_SWEEP_PATTERN = '10 0 * * *';

const amount = z.number().nonnegative();
const count = z.number().int().nonnegative();

/** The slice of `GET /misc/metrics?scope=home` the images show. */
export const sectionMetrics = z.object({
  totalActiveDReps: count,
  liveProposals: count.nullish(),
  epoch: count.nullish(),
  chainEpoch: count.nullish(),
  votingPower: z.object({ delegatedToDReps: amount }).partial().nullish(),
  treasury: z
    .object({
      balance: amount.nullable(),
      withdrawn: amount.nullable(),
      epoch: count.nullable(),
    })
    .partial()
    .nullish(),
  drepTurnout: z
    .object({
      percentage: z.number().min(0).max(100).nullable(),
      windowEpochs: z.number().int().positive(),
    })
    .partial()
    .nullish(),
});
export type SectionMetrics = z.infer<typeof sectionMetrics>;

type SectionCopy = { header: string; title: string; subtitle: string };
const COPY: Record<SectionId, SectionCopy> = {
  home: {
    header: 'Home',
    title: 'Cardano governance, for everyone',
    subtitle: 'DReps, governance actions, budgets and surveys in one place',
  },
  analytics: {
    header: 'Analytics',
    title: 'Governance analytics, for everyone',
    subtitle: 'Treasury, voting power and participation, epoch by epoch',
  },
};

/** Exactly what the image draws, plus the UTC day so the hash moves daily. */
export type SectionOg = {
  section: SectionId;
  figures: OgFigure[];
  /** `YYYY-MM-DD` (UTC) of the render; hashed, not drawn. */
  day: string;
};

const isSection = (id: string): id is SectionId =>
  (SECTION_IDS as readonly string[]).includes(id);

const ada = (value: number | null | undefined) =>
  adaValue(value, 'en', 'short', 'headline');
const epochNote = (epoch: number | null | undefined) =>
  epoch === null || epoch === undefined ? null : `epoch ${epochValue(epoch)}`;

/** The figure model for one section from the metrics aggregate. */
export function sectionOg(
  section: SectionId,
  metrics: SectionMetrics,
  now: Date,
): SectionOg {
  const epoch = metrics.epoch ?? metrics.chainEpoch;
  const turnout = metrics.drepTurnout?.percentage;
  const window = metrics.drepTurnout?.windowEpochs;
  const figures: OgFigure[] =
    section === 'home'
      ? [
          {
            label: 'Active DReps',
            value: countValue(metrics.totalActiveDReps, 'en'),
            note: epochNote(epoch),
          },
          {
            label: 'Open actions',
            value: countValue(metrics.liveProposals, 'en'),
            note: 'voting now',
          },
          {
            label: 'Delegated stake',
            value: ada(metrics.votingPower?.delegatedToDReps),
            note: 'to DReps',
          },
        ]
      : [
          {
            label: 'Treasury',
            value: ada(metrics.treasury?.balance),
            note: epochNote(metrics.treasury?.epoch),
          },
          {
            label: 'Withdrawn',
            value: ada(metrics.treasury?.withdrawn),
            note: 'enacted to date',
          },
          {
            label: 'DRep participation',
            value:
              turnout === null || turnout === undefined
                ? '—'
                : tallyPercent(turnout, 'en'),
            // The window the backend actually averaged over, never assumed.
            note: window === undefined ? null : `last ${window} epochs`,
          },
        ];
  return { section, figures, day: now.toISOString().slice(0, 10) };
}

export function renderSection(data: SectionOg) {
  const copy = COPY[data.section];
  return ogFrame({
    section: copy.header,
    children: [
      title(copy.title, copy.subtitle),
      spacer(),
      row(...data.figures.map(figureSlot)),
    ],
  });
}

/**
 * The learn pages' fixed artwork (Penpot board "OG — Section — Learn"),
 * committed as `frontend/public/og/section-learn.png`. Never queued; after a
 * change here, regenerate the file with
 * `OG_WRITE_LEARN=1 pnpm vitest run src/og-images/types/section.spec.ts`.
 */
export const renderLearn = () =>
  ogFrame({
    section: 'Learn',
    children: [
      title(
        'Learn Cardano governance',
        'CIP-1694, DReps and the Constitution, explained',
      ),
    ],
  });

/** Where the worker reads the aggregate: the backend API. */
export type SectionReader = { metrics(): Promise<SectionMetrics | null> };

const READ_TIMEOUT_MS = 15_000;

/** Reads `GET /misc/metrics?scope=home` at `OG_SOURCE_API_URL`. */
export function backendSectionReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): SectionReader {
  return {
    async metrics() {
      const root = base()?.replace(/\/$/, '');
      if (!root) throw new Error('OG_SOURCE_API_URL is not configured');
      const response = await fetcher(`${root}/misc/metrics?scope=home`, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      if (response.status === 404) return null;
      if (!response.ok)
        throw new Error(`GET /misc/metrics answered ${response.status}`);
      return sectionMetrics.parse(await response.json());
    },
  };
}

export function sectionType(
  reader: SectionReader = backendSectionReader(),
  clock: () => Date = () => new Date(),
) {
  return defineOgType<SectionOg>({
    type: SECTION_OG,
    async load(id) {
      if (!isSection(id)) return null;
      const metrics = await reader.metrics();
      return metrics ? sectionOg(id, metrics, clock()) : null;
    },
    // The day is hashed so each daily sweep publishes a fresh image URL.
    hashInput: (data) => data,
    cadence: {
      sweep: {
        pattern: SECTION_SWEEP_PATTERN,
        ids: () => Promise.resolve([...SECTION_IDS]),
      },
    },
    backfillIds: () => Promise.resolve([...SECTION_IDS]),
    render: renderSection,
  });
}
