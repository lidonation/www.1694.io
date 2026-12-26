import { z } from 'zod';
import {
  cutText,
  cutTextSchema,
  inOneLine,
  oneLine,
  pageUrlSchema,
} from './fields';
import type { PublicFetcher } from './public-fetcher';
import { defineTool, roomIn } from './tool';
import { readOrNull, ToolError } from './tool-error';

const PAGE_SIZE = 5;
/** Rows the API sends at once. It has no page numbers, only a next cursor. */
const API_PAGE_SIZE = 100;
const MAX_PAGE = 100;
/** Enough for the last page; stops a cursor that never ends. */
const MAX_READS = (MAX_PAGE * PAGE_SIZE) / API_PAGE_SIZE;

/** The one version of CIP-179 whose questions and answers can be read. */
const SURVEY_VERSION = 5;
const PAGES = 'cardano-governance-surveys';
const PROPOSAL_PAGES = 'cardano-governance-proposals';
const POLL_QUESTION =
  'Should this proposal be included in the next Cardano budget?';

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const text = z.string().nullish();

/** In the order of their CIP-179 role numbers. */
const roles = [
  'drep',
  'stake_pool',
  'committee',
  'stakeholder',
  'keyholder',
] as const;
const roleSchema = z.enum(roles);
const roleNames = (numbers: readonly number[] | null) =>
  roles.filter((_role, number) => numbers?.includes(number));

const sourceSchema = z
  .enum(['on_chain', 'govtool_poll'])
  .describe('On chain (CIP-179), or a GovTool poll on a budget proposal.');
const statusSchema = z.enum([
  'open',
  'closed',
  'sealed',
  'cancelled',
  'invalid',
  'unsupported',
  'unknown',
]);
const resultStateSchema = z
  .enum(['final', 'partial', 'sealed', 'none'])
  .describe(
    'Partial: the numbers can change. Sealed: the answers cannot be read yet. None: no answer counts.',
  );
type ResultState = z.output<typeof resultStateSchema>;

const surveySource = z.object({
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  survey_index: count,
  spec_version: z.int().nullable(),
  title: text,
  status: statusSchema
    .exclude(['unknown'])
    .optional()
    // A status we do not know yet must not hide the survey.
    .catch(undefined),
  valid: z.boolean(),
  invalid_reason: text,
  cancellation: z.unknown(),
  final: z.boolean().optional(),
  submission_mode: z.int().nullable(),
  reveal_status: text,
  end_epoch: count.nullable(),
  /** Unix seconds, within what a date can hold. */
  closes_at: count.max(8_640_000_000_000).nullish(),
  answers_received: count.optional(),
  answers_counted: count.optional(),
});
type SurveySource = z.output<typeof surveySource>;

/** Response fields that say how fresh a read of the chain is. */
const chainSource = {
  epoch: count.nullish(),
  freshness: z.enum(['current', 'stale']).nullish(),
};
const chainShape = {
  epoch: count.optional().describe('The Cardano epoch at the time of reading.'),
  stale: z
    .literal(true)
    .optional()
    .describe('Set when 1694.io is behind the chain.'),
};
const chainFields = (raw: z.output<z.ZodObject<typeof chainSource>>) => ({
  epoch: raw.epoch ?? undefined,
  stale: raw.freshness === 'stale' ? (true as const) : undefined,
});

/** The same reading of a survey's status as on its page. */
function statusOf(
  survey: SurveySource,
  epoch: number | null | undefined,
): z.output<typeof statusSchema> {
  const { spec_version, status, invalid_reason, end_epoch } = survey;
  if (spec_version === null || invalid_reason === 'malformed') return 'invalid';
  if (spec_version !== SURVEY_VERSION || status === 'unsupported')
    return 'unsupported';
  if (!survey.valid || invalid_reason || status === 'invalid') return 'invalid';
  if (survey.cancellation || status === 'cancelled') return 'cancelled';
  if (end_epoch !== null && epoch && epoch > end_epoch) return 'closed';
  return status ?? 'unknown';
}

function resultStateOf(
  { submission_mode, reveal_status, final }: SurveySource,
  status: z.output<typeof statusSchema>,
): ResultState {
  if (['cancelled', 'invalid', 'unsupported'].includes(status)) return 'none';
  const isSealed = status === 'sealed' || submission_mode === 1;
  if ((isSealed || reveal_status) && reveal_status !== 'opened')
    return 'sealed';
  return final ? 'final' : 'partial';
}

const closesOn = (seconds: number | null | undefined) =>
  seconds ? new Date(seconds * 1000).toISOString().slice(0, 10) : undefined;
const closesOnShape = z
  .string()
  .optional()
  .describe('The day it closes or closed. An estimate while it is open.');

const govtoolRow = z.object({
  proposalId: z.string(),
  /** The proposal's ID on 1694.io. */
  routeId: z.string().min(1),
  title: z.string().nullable(),
  status: z.enum(['open', 'closed']),
  responses: count,
});
const listResponse = z.object({
  ...chainSource,
  data: z.array(z.union([surveySource, govtoolRow])),
  next_cursor: z.string().nullable(),
});

const sorts = {
  newest: 'newest',
  closing: 'closing',
  most_answers: 'answers',
} as const;

export const listSurveys = defineTool({
  name: 'list_surveys',
  description:
    'Lists surveys that Cardano voters can answer, five per page: on-chain surveys (CIP-179), or with source govtool_poll the off-chain DRep polls on budget proposals. Says whether results are final, partial or still sealed; get_survey has the questions and results. A query does not find polls of the 1694.io Voting Center, whose titles are not on chain. An on-chain survey has its page at /cardano-governance-surveys/{id}, after the language in the address.',
  annotations,
  input: z.object({
    query: z
      .string()
      .trim()
      .min(1)
      // The API takes 256 bytes; a character takes at most three of them here.
      .max(85)
      .optional()
      .describe('Part of a title.'),
    source: sourceSchema.default('on_chain'),
    status: z
      .enum(['open', 'closed', 'sealed', 'cancelled', 'invalid'])
      .optional()
      .describe('Sealed: its answers are still encrypted.'),
    role: roleSchema.optional().describe('Only surveys this role can answer.'),
    sort: z.enum(['newest', 'closing', 'most_answers']).default('newest'),
    page: z.int().min(1).max(MAX_PAGE).default(1),
  }),
  output: z.object({
    url: pageUrlSchema,
    source: sourceSchema,
    total: count
      .optional()
      .describe('Rows on all pages. Absent when they were not all counted.'),
    page: count,
    more: z.boolean().describe('True when there is a next page.'),
    ...chainShape,
    surveys: z.array(
      z.object({
        id: z.string(),
        title: z.string().nullable(),
        status: statusSchema,
        results: resultStateSchema,
        answers: count.optional().describe('Answers counted.'),
        closesOn: closesOnShape,
      }),
    ),
  }),
  async read({ query, source, status, role, sort, page }, api) {
    const end = page * PAGE_SIZE;
    const rows: z.output<typeof listResponse>['data'] = [];
    let after: string | undefined;
    for (let reads = 0; reads < MAX_READS; reads += 1) {
      const found: z.output<typeof listResponse> = await api.get(
        source === 'on_chain' ? ['surveys'] : ['surveys', 'govtool'],
        listResponse,
        {
          q: query,
          status,
          role: role && roles.indexOf(role),
          order: sorts[sort],
          after,
        },
      );
      rows.push(...found.data);
      after = found.next_cursor ?? undefined;
      if (!after || rows.length >= end) return { ...found, rows };
    }
    throw new ToolError('unavailable');
  },
  project({ rows, next_cursor, ...chain }, { input, pageUrl }) {
    const start = (input.page - 1) * PAGE_SIZE;
    const shown = rows.slice(start, start + PAGE_SIZE);
    const list = pageUrl(PAGES);
    const result = (titleLimit: number) => ({
      url: input.source === 'on_chain' ? list : `${list}?source=govtool`,
      source: input.source,
      total: next_cursor ? undefined : rows.length,
      page: input.page,
      more: Boolean(next_cursor) || rows.length > start + PAGE_SIZE,
      ...chainFields(chain),
      surveys: shown.map((row) => {
        const title = row.title?.trim() ? oneLine(row.title, titleLimit) : null;
        if ('proposalId' in row)
          return {
            id: row.proposalId,
            title,
            status: row.status,
            results: row.status === 'open' ? 'partial' : 'final',
            answers: row.responses,
          } as const;
        const status = statusOf(row, chain.epoch);
        return {
          id: `${row.tx_hash}/${row.survey_index}`,
          title,
          status,
          results: resultStateOf(row, status),
          answers: row.answers_counted,
          closesOn: closesOn(row.closes_at),
        };
      }),
    });
    // Titles share the room that is left, so a full page always fits.
    const room = Math.floor(roomIn(result(0)) / Math.max(shown.length, 1));
    return result(Math.min(room, 120));
  },
});

/** A figure as the API gives it; text when a number would lose digits. */
const figure = z
  .union([z.number(), z.string().regex(/^-?\d{1,40}(\.\d)?$/)])
  .transform((value) => {
    const number = Number(value);
    return Math.abs(number) <= Number.MAX_SAFE_INTEGER
      ? Math.round(number * 100) / 100
      : String(value);
  });
const byOption = <Value extends z.ZodType>(value: Value) =>
  z.record(z.string().regex(/^(0|[1-9]\d{0,9})$/), value);

const tallyQuestion = <Type extends number, Figures extends z.ZodType>(
  type: Type,
  figures: Figures,
) =>
  z.object({
    question_index: count,
    type_tag: z.literal(type),
    answered: count,
    abstain: count,
    figures,
  });
const tallyResponse = z.object({
  data: z.object({
    phase: z.enum(['sealed', 'provisional', 'final']),
    roles: z.array(
      z.object({
        role: count,
        questions: z.array(
          z.discriminatedUnion('type_tag', [
            tallyQuestion(0, z.object({})),
            tallyQuestion(1, z.object({ option_counts: byOption(count) })),
            tallyQuestion(
              2,
              z.object({
                option_counts: byOption(count),
                none_selected: count,
              }),
            ),
            tallyQuestion(3, z.object({ first_preferences: byOption(count) })),
            tallyQuestion(
              4,
              z.object({
                median: figure.nullable(),
                lowest: figure.nullable(),
                highest: figure.nullable(),
              }),
            ),
            tallyQuestion(5, z.object({ points_total: byOption(figure) })),
            tallyQuestion(
              6,
              z.object({
                options: byOption(
                  z.object({
                    summary: z.union([
                      z.object({ mean: figure }).transform(({ mean }) => ({
                        isMean: true,
                        value: mean,
                      })),
                      z
                        .object({ median_level: figure })
                        .transform(({ median_level }) => ({
                          isMean: false,
                          value: median_level,
                        })),
                    ]),
                  }),
                ),
              }),
            ),
          ]),
        ),
      }),
    ),
  }),
});
type Tally = z.output<typeof tallyResponse>['data'];
type TallyQuestion = Tally['roles'][number]['questions'][number];

const questionTypes = [
  'custom',
  'single_choice',
  'multi_select',
  'ranking',
  'numeric',
  'points',
  'rating',
] as const;

const detailResponse = z.object({
  ...chainSource,
  data: surveySource.extend({
    description: text,
    owner_name: text,
    eligible_roles: z.array(z.int()).nullable(),
    content_anchor: z.object({ url: z.string() }).nullable(),
    action_ref: text,
    linked_actions: z.array(
      z.object({ tx_hash: z.string(), index: count, valid: z.boolean() }),
    ),
    questions: z.array(
      z.object({
        question_index: count,
        type_tag: z.int(),
        prompt: text,
        options: z.array(z.string()).nullable(),
        option_count: count.nullable(),
        spec: z
          .object({
            scale: z
              .object({ labels: z.array(z.string()).nullish().catch(null) })
              .optional()
              .catch(undefined),
          })
          .optional(),
      }),
    ),
  }),
});
type Detail = z.output<typeof detailResponse>['data'];
type Definition = Detail['questions'][number];

/** The survey's own words, when they are kept in a file outside the chain. */
const presentationResponse = z.object({
  status: z.literal('verified'),
  document: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    questions: z.array(
      z.object({ prompt: z.string(), options: z.array(z.string()).nullish() }),
    ),
  }),
});
type Wording = z.output<typeof presentationResponse>['document'];

/** Null when the file does not match the questions on chain. */
function matchingWording(
  file: z.output<typeof presentationResponse> | null,
  { questions }: Detail,
): Wording | null {
  const words = file?.document;
  const matches =
    words?.questions.length === questions.length &&
    questions.every(({ question_index, option_count }) => {
      const own = words.questions[question_index];
      return (
        own?.prompt.trim() &&
        (own.options?.length ?? 0) === (option_count ?? 0) &&
        !own.options?.some((label) => !label.trim())
      );
    });
  return matches ? words : null;
}

const value = z.union([z.number(), z.string()]).optional();
const optionShape = z.object({
  label: z.string(),
  drep: value,
  stake_pool: value,
  committee: value,
  stakeholder: value,
  keyholder: value,
} satisfies Record<'label' | (typeof roles)[number], z.ZodType>);
const optionMeasure = z
  .enum(['answers', 'first_choices', 'points', 'mean_rating', 'median_rating'])
  .describe('What the number of a role under an option is.');
const questionShape = z.object({
  number: count,
  prompt: z.string().nullable(),
  type: z
    .enum(questionTypes)
    .describe(
      'Custom answers have a format of their own, so only their number is given.',
    ),
  answers: z
    .array(
      z.object({
        role: roleSchema,
        answered: count,
        skipped: count,
        noneOfThese: count.optional(),
        median: value,
        lowest: value,
        highest: value,
      }),
    )
    .optional()
    .describe('Per role. A role without answers is absent.'),
  optionValues: optionMeasure.optional(),
  options: z.array(optionShape).optional(),
  optionsLeftOut: count
    .optional()
    .describe('Options that did not fit, lowest first. The page has them.'),
});
type Question = z.output<typeof questionShape>;

/** What each option got, and what that number is; null without options. */
function optionFigures(tally: TallyQuestion): {
  measure: z.output<typeof optionMeasure>;
  values: Record<string, number | string>;
} | null {
  switch (tally.type_tag) {
    case 1:
    case 2:
      return { measure: 'answers', values: tally.figures.option_counts };
    case 3:
      return {
        measure: 'first_choices',
        values: tally.figures.first_preferences,
      };
    case 5:
      return { measure: 'points', values: tally.figures.points_total };
    case 6: {
      const rated = Object.entries(tally.figures.options);
      const isMean = rated.some(([, { summary }]) => summary.isMean);
      return {
        measure: isMean ? 'mean_rating' : 'median_rating',
        values: Object.fromEntries(
          rated.map(([option, { summary }]) => [option, summary.value]),
        ),
      };
    }
    default:
      return null;
  }
}

/** Most options a question is drawn with; its author may declare billions. */
const MAX_OPTIONS = 100;

/**
 * Prepares one question and gives a function that writes it, with its texts cut
 * to a limit and with fewer options when asked.
 */
function questionWriter(
  definition: Definition,
  words: Wording | null,
  tally: Tally | null,
) {
  const { question_index: index, type_tag, option_count, spec } = definition;
  const own = words?.questions[index];
  // Only an invalid survey has another number, and its status says so.
  const type = questionTypes[type_tag] ?? 'custom';
  const answered = roles.flatMap((role, number) => {
    const found = tally?.roles
      .find((one) => one.role === number)
      ?.questions.find((one) => one.question_index === index);
    return found && found.answered + found.abstain > 0
      ? [{ role, found, figures: optionFigures(found) }]
      : [];
  });
  const measure = answered.find(({ figures }) => figures)?.figures?.measure;
  const labels = own?.options ?? definition.options;
  const total = labels?.length ?? option_count ?? 0;
  const levels = spec?.scale?.labels;
  const named = (value: number | string | undefined) =>
    (measure === 'median_rating' && levels?.[Number(value)]) || value;
  const scoreOf = (option: number) =>
    answered.reduce(
      (sum, { figures }) => sum + Number(figures?.values[option] ?? 0),
      0,
    );
  // Never one entry per declared option: a survey on chain sets that number.
  const candidates = new Set(
    Array.from({ length: Math.min(total, MAX_OPTIONS) }, (_none, at) => at),
  );
  for (const { figures } of answered)
    for (const option of Object.keys(figures?.values ?? {}))
      if (Number(option) < total) candidates.add(Number(option));
  const ranked = [...candidates].toSorted(
    (a, b) => scoreOf(b) - scoreOf(a) || a - b,
  );
  const prompt = own?.prompt ?? definition.prompt;

  const write = (promptLimit: number, labelLimit: number, most: number) => {
    const kept = ranked.slice(0, most).toSorted((a, b) => a - b);
    const isRated = type === 'rating';
    const question: Question = {
      number: index + 1,
      prompt: prompt?.trim() ? oneLine(prompt, promptLimit) : null,
      type,
      answers: tally
        ? answered.map(({ role, found }) => ({
            role,
            answered: found.answered,
            skipped: found.abstain,
            ...(found.type_tag === 2 && {
              noneOfThese: found.figures.none_selected,
            }),
            ...(found.type_tag === 4 && {
              median: found.figures.median ?? undefined,
              lowest: found.figures.lowest ?? undefined,
              highest: found.figures.highest ?? undefined,
            }),
          }))
        : undefined,
      optionValues: measure,
      options: total
        ? kept.map((option) => ({
            label: oneLine(
              labels?.[option]?.trim() || `Option ${option + 1}`,
              labelLimit,
            ),
            ...Object.fromEntries(
              answered.map(({ role, figures }) => {
                // An option nobody rated has no rating, not a rating of zero.
                const got =
                  figures?.values[option] ?? (isRated ? undefined : 0);
                const shown = named(got);
                return [
                  role,
                  typeof shown === 'string' ? oneLine(shown, 24) : shown,
                ];
              }),
            ),
          }))
        : undefined,
      optionsLeftOut: total > kept.length ? total - kept.length : undefined,
    };
    return question;
  };
  return { write, total };
}

/** The whole question, or null when it takes more than `room`. */
function fittingQuestion(
  { write, total }: ReturnType<typeof questionWriter>,
  room: number,
): Question | null {
  if (total > MAX_OPTIONS) return null;
  const question = write(300, 80, total);
  return JSON.stringify(question).length <= room ? question : null;
}

/** The question with shorter texts, and with its top options when it must. */
function squeezedQuestion(
  { write, total }: ReturnType<typeof questionWriter>,
  room: number,
): Question {
  for (let most = Math.min(total, MAX_OPTIONS); ; most -= 1) {
    const question = write(120, 32, most);
    if (most <= 0 || JSON.stringify(question).length <= room) return question;
  }
}

const sealedReasons: Partial<Record<string, string>> = {
  opening: 'The survey has closed and its sealed answers are being opened.',
  drand_unavailable:
    'The answers are sealed, and the service that opens them (Drand) cannot be reached now.',
  unsupported_chain:
    'The answers are sealed in a way that 1694.io cannot open.',
};
const invalidReasons: Partial<Record<string, string>> = {
  invalid_roles: 'invalid roles',
  invalid_question: 'an invalid question',
  end_epoch_not_future: 'an end that was not in the future',
  owner_not_proven: 'an owner that is not proven',
  malformed: 'a malformed definition',
};

/** Why there is no tally, or why it can still change. */
function reasonFor(
  state: ResultState,
  status: z.output<typeof statusSchema>,
  { reveal_status, invalid_reason }: SurveySource,
): string | undefined {
  if (state === 'final') return undefined;
  if (state === 'sealed')
    return (
      sealedReasons[reveal_status ?? ''] ??
      'The answers are sealed: they are encrypted, and open after the survey closes.'
    );
  if (state === 'partial')
    return status === 'closed'
      ? 'The survey has closed, but the roles of those who answered are still being checked.'
      : 'Counted so far. Roles are checked again when the survey closes.';
  if (status === 'cancelled')
    return 'Its owner cancelled the survey, so none of its answers count.';
  if (status === 'unsupported')
    return 'It uses a version of CIP-179 that 1694.io cannot read.';
  const problem = invalidReasons[invalid_reason ?? ''];
  return `The survey is not valid under CIP-179${
    problem ? ` (${problem})` : ''
  }, so its answers do not count.`;
}

const govtoolTally = z.object({ yes: count, no: count });
type Read =
  | {
      kind: 'on_chain';
      survey: Detail;
      chain: z.output<z.ZodObject<typeof chainSource>>;
      status: z.output<typeof statusSchema>;
      state: ResultState;
      wording: Wording | null;
      tally: Tally | null;
      unavailable: ('wording' | 'results')[];
    }
  | {
      kind: 'govtool_poll';
      poll: z.output<typeof govtoolRow>;
      tally: z.output<typeof govtoolTally> | null;
    };

/** What the tally says of itself wins over what the survey's record says. */
const phaseStates = {
  sealed: 'sealed',
  provisional: 'partial',
  final: 'final',
} as const;

async function readOnChain(
  tx: string,
  index: string,
  api: PublicFetcher,
): Promise<Extract<Read, { kind: 'on_chain' }>> {
  const path = ['surveys', tx, index];
  const { data: survey, ...chain } = await api.get(path, detailResponse);
  const status = statusOf(survey, chain.epoch);
  const known = resultStateOf(survey, status);
  // A cancelled survey has no results, but its page still shows its words.
  const isReadable = status !== 'invalid' && status !== 'unsupported';
  const hasFile = isReadable && survey.content_anchor !== null;
  const hasTally = known === 'final' || known === 'partial';
  const [file, counted] = await Promise.all([
    hasFile
      ? readOrNull(api.get([...path, 'presentation'], presentationResponse))
      : null,
    hasTally ? readOrNull(api.get([...path, 'tally'], tallyResponse)) : null,
  ]);
  const wording = matchingWording(file, survey);
  const phase = counted?.data.phase;
  return {
    kind: 'on_chain',
    survey,
    chain,
    status,
    state: phase ? phaseStates[phase] : known,
    wording,
    tally: counted && phase !== 'sealed' ? counted.data : null,
    unavailable: [
      ...(hasFile && !wording ? (['wording'] as const) : []),
      ...(hasTally && !counted ? (['results'] as const) : []),
    ],
  };
}

async function readGovtoolPoll(id: string, api: PublicFetcher): Promise<Read> {
  const path = ['surveys', 'govtool', 'proposals', id];
  const [poll, tally] = await Promise.all([
    api.get(path, govtoolRow),
    readOrNull(api.get([...path, 'tally'], govtoolTally)),
  ]);
  return { kind: 'govtool_poll', poll, tally };
}

const govtoolResults = {
  open: { state: 'partial', reason: 'Counted so far. DReps can still answer.' },
  closed: { state: 'final' },
} as const;

export const onChainId = /^([0-9a-f]{64})(?:\/|#|%23)(\d{1,5})$/i;
/** An on-chain survey, or the number of a GovTool poll. */
export const surveyId = new RegExp(`${onChainId.source}|^[1-9]\\d{0,14}$`, 'i');
const getOutput = z.object({
  url: pageUrlSchema,
  source: sourceSchema,
  title: z.string().nullable(),
  askedBy: z.string().optional(),
  status: statusSchema,
  closesOn: closesOnShape,
  roles: z.array(roleSchema).describe('Who can answer.'),
  answers: z
    .object({ received: count, counted: count })
    .optional()
    .describe('A changed answer, or one without the role, is not counted.'),
  results: z
    .object({ state: resultStateSchema, reason: z.string().optional() })
    .optional()
    .describe('Whether the results are final, and why not.'),
  actionId: z
    .string()
    .optional()
    .describe('The governance action it is about, as transaction#index.'),
  ...chainShape,
  unavailable: z
    .array(z.enum(['wording', 'results']))
    .optional()
    .describe(
      'Parts that could not be read now, or wording that does not match the chain.',
    ),
  description: cutTextSchema.optional(),
  questionCount: count,
  questions: z.array(questionShape),
  next: count
    .optional()
    .describe('The question to ask for next. Absent after the last one.'),
});

export const getSurvey = defineTool({
  name: 'get_survey',
  description:
    'Describes one Cardano survey or budget poll: who asked it, who can answer, its questions and options, and the results per role. Numbers count answers and are not weighted by stake, which the page shows first. Says when results are partial, or when answers are still sealed and there is no tally. A long survey comes a few questions at a time: pass next as question to go on. Who answered is not listed. Use search or list_surveys to find the ID.',
  annotations,
  input: z.object({
    id: z
      .string()
      .trim()
      .regex(
        surveyId,
        'Expected a transaction hash and index such as {hash}/0, or the number of a GovTool proposal.',
      )
      .describe(
        'Survey ID: the last two parts of the address of its page, as {hash}/{index}. A GovTool poll goes by a number from list_surveys.',
      ),
    question: z
      .int()
      .min(1)
      .max(65_536)
      .default(1)
      .describe('The question to start from.'),
  }),
  output: getOutput,
  async read({ id, question }, api): Promise<Read> {
    const [, tx, index] = onChainId.exec(id) ?? [];
    const found = tx
      ? await readOnChain(tx.toLowerCase(), String(Number(index)), api)
      : await readGovtoolPoll(id, api);
    const questions =
      found.kind === 'on_chain' ? found.survey.questions.length : 1;
    if (question > Math.max(questions, 1))
      throw new ToolError(
        'invalid_input',
        undefined,
        `This survey has no question ${question}. It has ${questions}.`,
      );
    return found;
  },
  project(found, { input, pageUrl }) {
    if (found.kind === 'govtool_poll') {
      const { poll, tally } = found;
      const answers = tally && tally.yes + tally.no;
      return {
        url: pageUrl(PROPOSAL_PAGES, poll.routeId),
        source: found.kind,
        title: poll.title?.trim() ? oneLine(poll.title, 120) : null,
        status: poll.status,
        roles: ['drep' as const],
        answers: {
          received: answers ?? poll.responses,
          counted: answers ?? poll.responses,
        },
        results: tally ? govtoolResults[poll.status] : undefined,
        unavailable: tally ? undefined : ['results' as const],
        questionCount: 1,
        questions: [
          {
            number: 1,
            prompt: POLL_QUESTION,
            type: 'single_choice' as const,
            ...(tally && { optionValues: 'answers' as const }),
            options: [
              { label: 'Yes', drep: tally?.yes },
              { label: 'No', drep: tally?.no },
            ],
          },
        ],
      };
    }
    const { survey, chain, status, state, wording, tally } = found;
    const link = survey.linked_actions.find(({ valid }) => valid);
    // A poll of the Voting Center is named by its action, not by its file.
    const title = (!survey.action_ref && wording?.title) || survey.title;
    const about = wording?.description || survey.description;
    const missing = found.unavailable;
    const questions: Question[] = [];
    const result: z.input<typeof getOutput> = {
      url: pageUrl(PAGES, survey.tx_hash, String(survey.survey_index)),
      source: found.kind,
      title: title?.trim() ? oneLine(title, 120) : null,
      askedBy: survey.owner_name ? oneLine(survey.owner_name, 40) : undefined,
      status,
      closesOn: closesOn(survey.closes_at),
      roles: roleNames(survey.eligible_roles),
      answers:
        survey.answers_received === undefined ||
        survey.answers_counted === undefined
          ? undefined
          : {
              received: survey.answers_received,
              counted: survey.answers_counted,
            },
      results: missing.includes('results')
        ? undefined
        : { state, reason: reasonFor(state, status, survey) },
      actionId: survey.action_ref ?? (link && `${link.tx_hash}#${link.index}`),
      ...chainFields(chain),
      unavailable: missing.length ? missing : undefined,
      description:
        input.question === 1 && about?.trim()
          ? cutText(inOneLine(about), 160)
          : undefined,
      questionCount: survey.questions.length,
      questions,
      // Assumed until the end, so there is always room to say it.
      next: survey.questions.length,
    };
    const ordered = survey.questions.toSorted(
      (a, b) => a.question_index - b.question_index,
    );
    let position = input.question - 1;
    for (; position < ordered.length; position += 1) {
      const writer = questionWriter(ordered[position], wording, tally);
      // A comma parts it from the question before it.
      let whole = fittingQuestion(writer, roomIn(result) - 1);
      if (!whole && questions.length) break;
      if (!whole) {
        // A question matters more than what the survey says about itself.
        delete result.description;
        whole = fittingQuestion(writer, roomIn(result));
      }
      questions.push(whole ?? squeezedQuestion(writer, roomIn(result)));
    }
    result.next = position < ordered.length ? position + 1 : undefined;
    return result;
  },
});
