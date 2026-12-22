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
import { ogText } from '../og-text';
import { defineOgType } from '../og-type';
import { OG_DEFAULT_LOCALE, type OgLocale } from '../queue';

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

/** Exactly what the image draws, plus the UTC day so the hash moves daily. */
export type SectionOg = {
  section: SectionId;
  figures: OgFigure[];
  /** `YYYY-MM-DD` (UTC) of the render; hashed, not drawn. */
  day: string;
};

const isSection = (id: string): id is SectionId =>
  (SECTION_IDS as readonly string[]).includes(id);

/** The figure model for one section from the metrics aggregate. */
export function sectionOg(
  section: SectionId,
  metrics: SectionMetrics,
  now: Date,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): SectionOg {
  const t = ogText(locale);
  const ada = (value: number | null | undefined) =>
    adaValue(value, locale, 'short', 'headline');
  const epochNote = (value: number | null | undefined) =>
    value === null || value === undefined
      ? null
      : t('epoch', { epoch: epochValue(value) });
  const epoch = metrics.epoch ?? metrics.chainEpoch;
  const turnout = metrics.drepTurnout?.percentage;
  const window = metrics.drepTurnout?.windowEpochs;
  const figures: OgFigure[] =
    section === 'home'
      ? [
          {
            label: t('section.activeDReps'),
            value: countValue(metrics.totalActiveDReps, locale),
            note: epochNote(epoch),
          },
          {
            label: t('section.openActions'),
            value: countValue(metrics.liveProposals, locale),
            note: t('section.votingNow'),
          },
          {
            label: t('section.delegatedStake'),
            value: ada(metrics.votingPower?.delegatedToDReps),
            note: t('section.toDReps'),
          },
        ]
      : [
          {
            label: t('section.treasury'),
            value: ada(metrics.treasury?.balance),
            note: epochNote(metrics.treasury?.epoch),
          },
          {
            label: t('section.withdrawn'),
            value: ada(metrics.treasury?.withdrawn),
            note: t('section.enactedToDate'),
          },
          {
            label: t('section.participation'),
            value:
              turnout === null || turnout === undefined
                ? '—'
                : tallyPercent(turnout, locale),
            // The window the backend actually averaged over, never assumed.
            note:
              window === undefined
                ? null
                : t('section.lastEpochs', { count: window }),
          },
        ];
  return { section, figures, day: now.toISOString().slice(0, 10) };
}

export function renderSection(
  data: SectionOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  const key = `section.${data.section}` as const;
  return ogFrame({
    section: t(key),
    children: [
      title(t(`${key}.title`), t(`${key}.subtitle`)),
      spacer(),
      row(...data.figures.map(figureSlot)),
    ],
  });
}

/**
 * The learn pages' fixed artwork (Penpot board "OG — Section — Learn"),
 * committed as `frontend/public/og/section-learn.png`, with one
 * `section-learn.<locale>.png` per translation. Never queued; after a
 * change here, regenerate the files with
 * `OG_WRITE_LEARN=1 pnpm vitest run src/og-images/types/section.spec.ts`.
 */
export function renderLearn(locale: OgLocale = OG_DEFAULT_LOCALE) {
  const t = ogText(locale);
  return ogFrame({
    section: t('learn'),
    children: [title(t('learn.title'), t('learn.subtitle'))],
  });
}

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
    async source(id) {
      if (!isSection(id)) return null;
      const metrics = await reader.metrics();
      if (!metrics) return null;
      const now = clock();
      return (locale) => sectionOg(id, metrics, now, locale);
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
