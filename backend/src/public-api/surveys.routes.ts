import { z } from 'zod';
import {
  count,
  defineRoute,
  epochPoint,
  exampleFreshness,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
} from './contract';

const TAG = 'Surveys';

/** In the order of the codes in CIP-179. */
export const ROLES = [
  'drep',
  'spo',
  'committee',
  'stakeholder',
  'keyholder',
] as const;
export const QUESTION_TYPES = [
  'text',
  'single-choice',
  'multiple-choice',
  'ranking',
  'number',
  'points',
  'rating',
] as const;

const role = z
  .enum(ROLES)
  .describe(
    '`spo`: stake pool operator. `committee`: the constitutional committee. `stakeholder`: anyone who stakes. `keyholder`: anyone with a payment key.',
  );
const status = z.enum(['open', 'closed', 'sealed', 'cancelled']);
const decimal = z
  .string()
  .describe('A number, as a string so no digit is lost.');

const summary = {
  id: z
    .string()
    .describe('The transaction hash, `#` and the index in that transaction.'),
  title: z
    .string()
    .nullable()
    .describe('Null when the text is in `document` only.'),
  description: z.string().nullable().describe('As `title`.'),
  status: status.describe(
    '`sealed`: closed, and the encrypted answers are not opened yet.',
  ),
  submitted: epochPoint.describe('The epoch it was put on chain.'),
  closes: epochPoint.describe(
    'The last epoch to answer in, and when that epoch ends.',
  ),
  roles: z.array(role).describe('Who may answer.'),
  sealedAnswers: z
    .boolean()
    .describe('True when answers are encrypted until the survey closes.'),
  answersReceived: count,
  document: z
    .object({
      url: z.string(),
      hash: z.string().describe('Blake2b-256 of the document, from the chain.'),
    })
    .meta({ id: 'SurveyDocument' })
    .nullable()
    .describe(
      'Where the author keeps the text of the survey, when it is not on chain. This API does not read it.',
    ),
  governanceActionIds: z
    .array(z.string())
    .describe('CIP-129 IDs of the governance actions it is about.'),
  url: z.string().describe('Its page on 1694.io.'),
};

const listItem = z.object(summary).meta({ id: 'SurveySummary' });

const optionResult = z
  .object({
    option: count.describe('Position in `options` of the question, from 0.'),
    answers: count.describe(
      'How many chose it, ranked it first, gave it points, or rated it.',
    ),
    ranked: count.nullable().describe('For a ranking: how many ranked it.'),
    points: decimal
      .nullable()
      .describe('For points: all points together, as a string.'),
    mean: z.number().nullable().describe('For a rating in numbers.'),
    medianLevel: decimal
      .nullable()
      .describe('For a rating in named levels: the position of the level.'),
  })
  .meta({ id: 'SurveyOptionResult' });

const questionResult = z
  .object({
    question: count.describe('`index` of the question.'),
    answers: count,
    abstained: count,
    options: z
      .array(optionResult)
      .describe('Options that got an answer. Empty for a text or a number.'),
    noneSelected: count
      .nullable()
      .describe('For multiple choice: how many chose none of the options.'),
    numbers: z
      .object({
        lowest: decimal.nullable(),
        lowerQuartile: decimal.nullable(),
        median: decimal.nullable(),
        upperQuartile: decimal.nullable(),
        highest: decimal.nullable(),
      })
      .meta({ id: 'SurveyNumbers' })
      .nullable()
      .describe('For a number.'),
  })
  .meta({ id: 'SurveyQuestionResult' });

const record = z
  .object({
    ...summary,
    questions: z.array(
      z
        .object({
          index: count,
          type: z.enum(QUESTION_TYPES),
          required: z.boolean(),
          prompt: z.string().nullable().describe('As `title`.'),
          options: z
            .array(z.string())
            .nullable()
            .describe(
              'Null when the question has none, or they are in `document`.',
            ),
          levels: z
            .array(z.string())
            .nullable()
            .describe(
              'For a rating in named levels: their names, by position from 0.',
            ),
          range: z
            .object({ lowest: decimal, highest: decimal })
            .meta({ id: 'SurveyRange' })
            .nullable()
            .describe('For a number, or a rating in numbers: what is allowed.'),
        })
        .meta({ id: 'SurveyQuestion' }),
    ),
    resultState: z
      .enum(['pending', 'sealed', 'final', 'none'])
      .describe(
        '`pending`: still open or being counted. `sealed`: the answers are still encrypted. `final`: the numbers will not change. `none`: it was cancelled.',
      ),
    result: z
      .object({
        answersCounted: count.describe(
          'Answers left after replaced and invalid ones.',
        ),
        roles: z.array(
          z
            .object({
              role,
              answers: count,
              questions: z.array(questionResult),
            })
            .meta({ id: 'SurveyRoleResult' }),
        ),
      })
      .meta({ id: 'SurveyResult' })
      .nullable()
      .describe(
        'Totals for each role. Every answer counts once, whatever stake is behind it. Null until `resultState` is `final`. Single answers, and who gave them, are not in this API.',
      ),
  })
  .meta({ id: 'Survey' });

const example = {
  id: `${'0'.repeat(64)}#0`,
  title: 'Minimum fees',
  description: 'Asks about the minimum fees of stake pools.',
  status: 'closed' as const,
  submitted: { epoch: 555, date: '2025-04-23T21:44:51.000Z' },
  closes: { epoch: 560, date: '2025-05-23T21:44:51.000Z' },
  roles: ['drep' as const, 'spo' as const],
  sealedAnswers: false,
  answersReceived: 18,
  document: null,
  governanceActionIds: [],
  url: `https://www.1694.io/cardano-governance-surveys/${'0'.repeat(64)}/0`,
};

export const listSurveys = defineRoute({
  path: '/v1/surveys',
  operationId: 'listSurveys',
  tag: TAG,
  summary: 'List surveys',
  description:
    'Valid CIP-179 surveys on chain, the newest first. A survey that breaks the rules of CIP-179, or follows an older version, is left out.',
  params: noInput,
  query: z.object({
    ...pageQuery,
    status: status.optional().describe('Only surveys with this status.'),
  }),
  output: pageAnswer(listItem),
  cacheSeconds: 60,
  hidesContacts: true,
  example: {
    params: {},
    query: { status: 'closed' },
    answer: {
      data: [example],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});

export const getSurvey = defineRoute({
  path: '/v1/surveys/{id}',
  operationId: 'getSurvey',
  tag: TAG,
  summary: 'Get one survey',
  description:
    'One survey: its questions and, once it is closed and counted, the result for each role.',
  params: z.object({
    id: z
      .string()
      .regex(/^[0-9a-f]{64}(#(0|[1-9][0-9]{0,4}))?$/)
      .describe(
        'Transaction hash followed by `%23` and the index. The index is 0 when it is left out.',
      ),
  }),
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 60,
  hidesContacts: true,
  example: {
    params: { id: example.id },
    query: {},
    answer: {
      data: {
        ...example,
        questions: [
          {
            index: 0,
            type: 'single-choice',
            required: false,
            prompt: 'Should the minimum fee change?',
            options: ['Yes', 'No'],
            levels: null,
            range: null,
          },
        ],
        resultState: 'final',
        result: {
          answersCounted: 8,
          roles: [
            {
              role: 'drep',
              answers: 8,
              questions: [
                {
                  question: 0,
                  answers: 7,
                  abstained: 1,
                  options: [
                    {
                      option: 0,
                      answers: 4,
                      ranked: null,
                      points: null,
                      mean: null,
                      medianLevel: null,
                    },
                    {
                      option: 1,
                      answers: 3,
                      ranked: null,
                      points: null,
                      mean: null,
                      medianLevel: null,
                    },
                  ],
                  noneSelected: null,
                  numbers: null,
                },
              ],
            },
          ],
        },
      },
      freshness: exampleFreshness,
    },
  },
});
