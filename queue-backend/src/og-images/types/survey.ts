import { z } from 'zod';
import {
  adaValue,
  countValue,
  figureSlot,
  ogFrame,
  row,
  spacer,
  splitBar,
  statusChip,
  tallyPercent,
  title,
  turnoutBar,
  type OgSplitSegment,
  type OgTone,
} from '../kit';
import { isOgMessageKey, ogText } from '../og-text';
import { defineOgType } from '../og-type';
import {
  SURVEY_OG_THROTTLE_MS,
  OG_DEFAULT_LOCALE,
  type OgLocale,
} from '../queue';
import { sourceApi } from './governance-action';

/**
 * Survey preview images (#797), drawn to the Penpot board "OG — Survey"
 * (#790): status chip, title, turnout of the headline role with the stake
 * behind its responses, and how the first choice question's answers split.
 * Figures come from the same public survey records the page reads.
 */

export const SURVEY_OG = 'survey';

/**
 * The CIP-179 role the turnout bar shows when several may answer: DReps, then SPOs
 * (the roles with a published eligible total), then the rest.
 */
const ROLE_ORDER = [0, 1, 3, 2, 4];
/** Above this many answer options the rest fold into one "Other" segment. */
const TOP_ANSWERS = 3;

const STATUSES = ['open', 'sealed', 'closed', 'cancelled'] as const;
export type SurveyStatus = (typeof STATUSES)[number];
/** Chip colour by status; the words are in `../messages`. */
const TONE: Record<SurveyStatus, OgTone> = {
  open: 'warn',
  sealed: 'info',
  closed: 'ok',
  cancelled: 'bad',
};
/** Half the 1072px row each, with the board's 40px gap between. */
const BAR_WIDTH = 516;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const count = z.number().int().nonnegative();
const surveyIndex = count.max(65535);

/** The slice of `GET /surveys/:tx/:index` the image needs. */
export const surveyDetailSource = z.object({
  data: z.object({
    tx_hash: hash,
    survey_index: surveyIndex,
    valid: z.boolean(),
    spec_version: z.number().int().nullable(),
    status: z
      .enum(['open', 'sealed', 'closed', 'cancelled', 'invalid', 'unsupported'])
      .optional(),
    invalid_reason: z.string().nullish(),
    title: z.string().nullish(),
    eligible_roles: z.array(z.number().int()).nullable(),
    content_anchor: z.unknown().nullish(),
    questions: z.array(
      z.object({
        question_index: count,
        type_tag: z.number().int(),
        options: z.array(z.string()).nullable(),
        option_count: count.nullable(),
      }),
    ),
  }),
});
export type SurveyDetailSource = z.infer<typeof surveyDetailSource>['data'];

const lovelace = z.string().regex(/^\d{1,30}$/);
/** The slice of `GET /surveys/:tx/:index/tally?count=stake` the image needs. */
export const surveyTallySource = z.union([
  z.object({
    data: z.object({
      phase: z.enum(['sealed', 'provisional', 'final']),
      roles: z.array(
        z.object({
          role: count,
          answered: count,
          questions: z.array(
            z.object({
              question_index: count,
              type_tag: z.number().int(),
              answered: count,
              figures: z.record(z.string(), z.unknown()),
            }),
          ),
          stake: z
            .object({
              responded_lovelace: lovelace,
              active_lovelace: lovelace.nullable(),
              eligible: count.nullable(),
            })
            .optional()
            .catch(undefined),
        }),
      ),
    }),
  }),
  z.object({ data: z.null() }),
]);
export type SurveyTallySource = z.infer<typeof surveyTallySource>;

/** Verified off-chain wording, when the survey's anchor resolves. */
export const surveyPresentationSource = z.object({
  status: z.string(),
  document: z
    .object({
      title: z.string().optional(),
      questions: z
        .array(z.object({ options: z.array(z.string()).nullish() }))
        .optional(),
    })
    .nullish(),
});
export type SurveyPresentationSource = z.infer<typeof surveyPresentationSource>;

export type SurveyTurnout = {
  role: number;
  /** The role's unit, as printed after the counts: `DReps`. */
  unit: string;
  responses: number;
  /** How many of the role could answer; null where unpublished. */
  eligible: number | null;
  /** Stake behind the responses, as printed: `₳ 2.14B`. */
  stake: string | null;
  /** Share of the role's active stake, rounded to the printed decimal. */
  stakeShare: number | null;
};

export type SurveySplit = {
  /** Responses to the question the split is drawn from. */
  responses: number;
  segments: OgSplitSegment[];
};

/** Exactly what the image draws; the content hash covers this and nothing else. */
export type SurveyOg = {
  title: string | null;
  status: SurveyStatus;
  /** The tally's phase; a closed survey is final only once it is `final`. */
  phase: 'sealed' | 'provisional' | 'final' | null;
  turnout: SurveyTurnout | null;
  split: SurveySplit | null;
};

/** The id the queue keys a survey by: `<tx hash>#<index>`. */
export const surveyOgId = (tx: string, index: number) => `${tx}#${index}`;

export function parseSurveyOgId(id: string) {
  const match = /^([0-9a-f]{64})#(0|[1-9]\d{0,4})$/.exec(id);
  if (!match) return null;
  const index = Number(match[2]);
  return index <= 65535 ? { tx: match[1], index } : null;
}

type TallyRole = NonNullable<SurveyTallySource['data']>['roles'][number];

function headlineRole(
  eligibleRoles: readonly number[] | null,
  roles: readonly TallyRole[],
) {
  const eligible = new Set(eligibleRoles ?? roles.map((entry) => entry.role));
  for (const role of ROLE_ORDER) {
    const found = roles.find((entry) => entry.role === role);
    if (found && eligible.has(role)) return found;
  }
  return null;
}

/** Per mille in integers, so very large lovelace sums keep their precision. */
function stakeShare(responded: string, active: string | null) {
  if (!active || BigInt(active) === BigInt(0)) return null;
  const a = BigInt(active);
  return Number((BigInt(responded) * BigInt(1000) + a / BigInt(2)) / a) / 10;
}

function turnoutOf(entry: TallyRole, locale: OgLocale): SurveyTurnout {
  const unit = `survey.unit.${entry.role}`;
  const stake = entry.stake;
  return {
    role: entry.role,
    unit: ogText(locale)(isOgMessageKey(unit) ? unit : 'survey.unit.other'),
    responses: entry.answered,
    eligible: stake?.eligible ?? null,
    stake: stake
      ? adaValue(
          Number(BigInt(stake.responded_lovelace) / BigInt(1_000_000)),
          locale,
          'short',
          'headline',
        )
      : null,
    stakeShare: stake
      ? stakeShare(stake.responded_lovelace, stake.active_lovelace)
      : null,
  };
}

const optionCounts = z.record(z.string().regex(/^\d{1,10}$/), count);

/**
 * How the first single- or multiple-choice question's answers split, top
 * three options by count and the rest as "Other". Shares are of the options
 * chosen, so a multiple-choice split still adds up to 100%.
 */
function splitOf(
  entry: TallyRole,
  detail: SurveyDetailSource,
  presentation: SurveyPresentationSource | null,
  locale: OgLocale,
): SurveySplit | null {
  const t = ogText(locale);
  const question = [...entry.questions]
    .sort((a, b) => a.question_index - b.question_index)
    .find((q) => q.type_tag === 1 || q.type_tag === 2);
  if (!question || question.answered === 0) return null;
  const parsed = optionCounts.safeParse(question.figures.option_counts);
  if (!parsed.success) return null;
  const counted = Object.entries(parsed.data)
    .map(([option, n]) => ({ option: Number(option), n }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n || a.option - b.option);
  const total = counted.reduce((sum, { n }) => sum + n, 0);
  if (total === 0) return null;
  const definition = detail.questions.find(
    (q) => q.question_index === question.question_index,
  );
  const verified =
    presentation?.status === 'verified'
      ? presentation.document?.questions?.[question.question_index]?.options
      : null;
  const label = (option: number) =>
    definition?.options?.[option]?.trim() ||
    verified?.[option]?.trim() ||
    t('survey.option', { number: option + 1 });
  const share = (n: number) => Math.round((n * 1000) / total) / 10;
  const top =
    counted.length > TOP_ANSWERS + 1 ? counted.slice(0, TOP_ANSWERS) : counted;
  const rest = counted.slice(top.length).reduce((sum, { n }) => sum + n, 0);
  return {
    responses: question.answered,
    segments: [
      ...top.map(({ option, n }) => ({
        label: label(option),
        percentage: share(n),
      })),
      ...(rest > 0
        ? [{ label: t('survey.other'), percentage: share(rest) }]
        : []),
    ],
  };
}

/** Whether the survey is public and readable enough to draw. */
export function drawable(detail: SurveyDetailSource) {
  return (
    detail.valid &&
    detail.spec_version === 5 &&
    !detail.invalid_reason &&
    STATUSES.some((status) => status === detail.status)
  );
}

/** The figure model from the survey record, its tally and its wording. */
export function surveyOg(
  detail: SurveyDetailSource,
  tally: SurveyTallySource,
  presentation: SurveyPresentationSource | null = null,
  locale: OgLocale = OG_DEFAULT_LOCALE,
): SurveyOg {
  const status = STATUSES.find((value) => value === detail.status) ?? 'open';
  const verifiedTitle =
    presentation?.status === 'verified'
      ? presentation.document?.title?.trim()
      : null;
  const entry = tally.data
    ? headlineRole(detail.eligible_roles, tally.data.roles)
    : null;
  return {
    title: detail.title?.trim() || verifiedTitle || null,
    status,
    phase: tally.data?.phase ?? null,
    turnout: entry ? turnoutOf(entry, locale) : null,
    split:
      entry && tally.data?.phase !== 'sealed'
        ? splitOf(entry, detail, presentation, locale)
        : null,
  };
}

/** Roles whose responses carry stake: DReps, SPOs and stakeholders. */
const STAKE_ROLES: ReadonlySet<number> = new Set([0, 1, 3]);

/**
 * Cancelled, or closed with its final tally: never changes again. A final
 * render that missed its stake figures (weighting briefly unavailable) is not
 * frozen, so the next render can still add them.
 */
export const surveyFrozen = (data: SurveyOg) =>
  data.status === 'cancelled' ||
  (data.status === 'closed' &&
    data.phase === 'final' &&
    (!data.turnout ||
      data.turnout.responses === 0 ||
      !STAKE_ROLES.has(data.turnout.role) ||
      data.turnout.stake !== null));

function turnoutPiece(turnout: SurveyTurnout, locale: OgLocale) {
  const t = ogText(locale);
  const stake = turnout.stake
    ? t('survey.stakeBehind', { stake: turnout.stake })
    : null;
  // The figure's note fits 32 characters: the stake, without its share.
  if (turnout.eligible === null)
    return figureSlot({
      label: t('turnout'),
      value: t('survey.count', {
        count: countValue(turnout.responses, locale),
        unit: turnout.unit,
      }),
      note: stake,
    });
  const share =
    turnout.stakeShare === null
      ? null
      : t('turnout.ofActiveStake', {
          share: tallyPercent(turnout.stakeShare, locale),
        });
  return turnoutBar({
    label: t('turnout'),
    count: turnout.responses,
    eligible: turnout.eligible,
    unit: turnout.unit,
    figure: t('turnout.of', {
      count: countValue(turnout.responses, locale),
      total: countValue(turnout.eligible, locale),
      unit: turnout.unit,
    }),
    note: [stake, share].filter(Boolean).join(' · ') || null,
    width: BAR_WIDTH,
  });
}

export function renderSurvey(
  data: SurveyOg,
  locale: OgLocale = OG_DEFAULT_LOCALE,
) {
  const t = ogText(locale);
  return ogFrame({
    section: t('survey'),
    children: [
      statusChip(t(`survey.status.${data.status}`), TONE[data.status]),
      title(data.title || t('survey')),
      spacer(),
      row(
        data.turnout ? turnoutPiece(data.turnout, locale) : null,
        data.split
          ? splitBar({
              label: t('survey.topAnswers'),
              figure: t('survey.responses', {
                count: countValue(data.split.responses, locale),
              }),
              segments: data.split.segments,
              locale,
              width: BAR_WIDTH,
            })
          : null,
      ),
    ],
  });
}

/** Where the worker reads public survey records: the backend API. */
export type SurveyReader = {
  detail(tx: string, index: number): Promise<SurveyDetailSource | null>;
  tally(tx: string, index: number): Promise<SurveyTallySource | null>;
  presentation(
    tx: string,
    index: number,
  ): Promise<SurveyPresentationSource | null>;
  /** Open and sealed surveys, and closed ones still waiting on their final tally. */
  live(): Promise<SurveyProgress[]>;
  progress(tx: string, index: number): Promise<SurveyProgress | null>;
  /** Every survey in any status, for the backfill; invalid ones load as null. */
  allIds(): Promise<string[]>;
};

const LIST_PAGES = 20;
/** A runaway pager stops here, far beyond the surveys on chain. */
const ALL_PAGES = 200;
const surveyProgress = z.object({
  tx_hash: hash,
  survey_index: surveyIndex,
  status: z.string().optional(),
  final: z.boolean().optional(),
  answers_received: count.optional(),
  answers_counted: count.optional(),
});
/** A survey's figures as both the list and the detail route give them. */
export type SurveyProgress = z.infer<typeof surveyProgress>;
const surveyDetailProgress = z.object({ data: surveyProgress });
/** A survey that changes status while the lists are read appears in two of them. */
const idsOf = (surveys: readonly SurveyProgress[]) => [
  ...new Set(
    surveys.map((survey) => surveyOgId(survey.tx_hash, survey.survey_index)),
  ),
];
const listPage = z.object({
  data: z.array(surveyProgress),
  next_cursor: z.string().nullable(),
});

export function backendSurveyReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): SurveyReader {
  const get = sourceApi(base, fetcher);
  const path = (tx: string, index: number) => `/surveys/${tx}/${index}`;
  return {
    async detail(tx, index) {
      const body = await get(path(tx, index));
      if (body === null) return null;
      const { data } = surveyDetailSource.parse(body);
      // Another spelling of the id would store a second image for one survey.
      return data.tx_hash === tx && data.survey_index === index ? data : null;
    },
    async tally(tx, index) {
      // Stake figures need the weighted read; counts alone still draw.
      const body = await get(`${path(tx, index)}/tally?count=stake`).catch(() =>
        get(`${path(tx, index)}/tally`),
      );
      return body === null ? null : surveyTallySource.parse(body);
    },
    async presentation(tx, index) {
      const body = await get(`${path(tx, index)}/presentation`).catch(
        () => null,
      );
      const parsed = surveyPresentationSource.safeParse(body);
      return parsed.success ? parsed.data : null;
    },
    async progress(tx, index) {
      const body = await get(path(tx, index));
      return body === null ? null : surveyDetailProgress.parse(body).data;
    },
    async live() {
      const surveys: SurveyProgress[] = [];
      for (const filter of [
        'status=open',
        'status=sealed',
        'status=closed&final=false',
      ])
        surveys.push(...(await list(filter, LIST_PAGES)));
      return surveys;
    },
    allIds: async () => idsOf(await list('', ALL_PAGES)),
  };

  async function list(filter: string, maxPages: number) {
    const surveys: SurveyProgress[] = [];
    let after: string | null = null;
    for (let page = 0; page < maxPages; page++) {
      const query = [filter, after && `after=${encodeURIComponent(after)}`]
        .filter(Boolean)
        .join('&');
      const body = await get(`/surveys${query ? `?${query}` : ''}`);
      if (body === null) break;
      const parsed = listPage.parse(body);
      surveys.push(...parsed.data);
      after = parsed.next_cursor;
      if (!after) break;
    }
    return surveys;
  }
}

export function surveyType(reader: SurveyReader = backendSurveyReader()) {
  return defineOgType<SurveyOg>({
    type: SURVEY_OG,
    async source(id) {
      const ref = parseSurveyOgId(id);
      if (!ref) return null;
      const detail = await reader.detail(ref.tx, ref.index);
      // Invalid, unsupported or unknown surveys keep the branded card.
      if (!detail || !drawable(detail)) return null;
      const tally = await reader.tally(ref.tx, ref.index);
      if (!tally) return null;
      const needsWording =
        Boolean(detail.content_anchor) &&
        (!detail.title?.trim() ||
          detail.questions.some((q) => !q.options?.length));
      const presentation = needsWording
        ? await reader.presentation(ref.tx, ref.index)
        : null;
      return (locale) => surveyOg(detail, tally, presentation, locale);
    },
    hashInput: (data) => data,
    cadence: {
      throttleMs: SURVEY_OG_THROTTLE_MS,
      // Open surveys refresh daily; finished ones are not listed, and frozen.
      sweep: {
        pattern: '40 3 * * *',
        ids: async () => idsOf(await reader.live()),
      },
      frozen: surveyFrozen,
    },
    backfillIds: () => reader.allIds(),
    render: renderSurvey,
  });
}
