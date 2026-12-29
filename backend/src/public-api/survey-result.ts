import { z } from 'zod';
import type { GatewaySurveys } from 'src/action-surveys/gateway-surveys';
import type { RouteAnswer } from './contract';
import { type getSurvey, ROLES } from './surveys.routes';

type Tally = Awaited<ReturnType<GatewaySurveys['tally']>>['data'];
type Result = NonNullable<RouteAnswer<typeof getSurvey>['data']['result']>;
type QuestionResult = Result['roles'][number]['questions'][number];
type OptionResult = QuestionResult['options'][number];

const tallied = z.int().min(0);
/** The gateway sends a number past 2^53 as a string. */
const number = z
  .union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)])
  .transform(String);
const perOption = z.record(z.string().regex(/^\d+$/), tallied);
/** The figures of each question type of CIP-179, by its code. */
const figures = {
  choice: z.object({
    option_counts: perOption,
    none_selected: tallied.optional(),
  }),
  ranking: z.object({ first_preferences: perOption, ranked_by: perOption }),
  number: z.object({
    lowest: number.nullable(),
    q1: number.nullable(),
    median: number.nullable(),
    q3: number.nullable(),
    highest: number.nullable(),
  }),
  points: z.object({
    points_total: z.record(z.string().regex(/^\d+$/), number),
    givers: perOption,
  }),
  rating: z.object({
    options: z.record(
      z.string().regex(/^\d+$/),
      z.object({
        count: tallied,
        summary: z.union([
          z.object({ mean: z.number() }),
          z.object({ median_level: number }),
        ]),
      }),
    ),
  }),
};

const range = z.object({ min: number, max: number });
const labels = z.object({ labels: z.array(z.string()) });

/** What a question lets people answer: named levels, a range of numbers, or neither. */
export function scaleOf(spec: Record<string, unknown> = {}) {
  const scale = spec.scale ?? spec;
  const allowed = range.safeParse(scale).data;
  return {
    levels: labels.safeParse(scale).data?.labels ?? null,
    range: allowed ? { lowest: allowed.min, highest: allowed.max } : null,
  };
}

const options = <T>(
  counts: Record<string, T>,
  read: (
    value: T,
    option: string,
  ) => Partial<OptionResult> & { answers: number },
): OptionResult[] =>
  Object.entries(counts)
    .map(([option, value]) => ({
      option: Number(option),
      ranked: null,
      points: null,
      mean: null,
      medianLevel: null,
      ...read(value, option),
    }))
    .sort((a, b) => a.option - b.option);

function outcome(
  type: number,
  sent: Record<string, unknown>,
): Partial<QuestionResult> {
  switch (type) {
    case 0:
      return {};
    case 1:
    case 2: {
      const { option_counts, none_selected = null } =
        figures.choice.parse(sent);
      return {
        options: options(option_counts, (answers) => ({ answers })),
        noneSelected: none_selected,
      };
    }
    case 3: {
      const { first_preferences, ranked_by } = figures.ranking.parse(sent);
      return {
        options: options(ranked_by, (ranked, option) => ({
          answers: first_preferences[option] ?? 0,
          ranked,
        })),
      };
    }
    case 4: {
      const { lowest, q1, median, q3, highest } = figures.number.parse(sent);
      return {
        numbers: {
          lowest,
          lowerQuartile: q1,
          median,
          upperQuartile: q3,
          highest,
        },
      };
    }
    case 5: {
      const { points_total, givers } = figures.points.parse(sent);
      return {
        options: options(points_total, (points, option) => ({
          answers: givers[option] ?? 0,
          points,
        })),
      };
    }
    case 6:
      return {
        options: options(figures.rating.parse(sent).options, (rating) => ({
          answers: rating.count,
          ...('mean' in rating.summary
            ? { mean: rating.summary.mean }
            : { medianLevel: rating.summary.median_level }),
        })),
      };
    default:
      throw new Error(`Unknown survey question type ${type}`);
  }
}

/** The totals of a finished survey. Throws when the gateway sends another shape. */
export const surveyResult = (tally: Tally): Result => ({
  answersCounted: tally.answers_counted,
  roles: tally.roles
    .filter(({ role }) => role in ROLES)
    .map(({ role, answered, questions }) => ({
      role: ROLES[role],
      answers: answered,
      questions: questions.map((question) => ({
        question: question.question_index,
        answers: question.answered,
        abstained: question.abstain,
        options: [],
        noneSelected: null,
        numbers: null,
        ...outcome(question.type_tag, question.figures),
      })),
    })),
});
