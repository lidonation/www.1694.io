import { z } from 'zod';
import { CIP179_CHUNK_BYTES } from './cip179-answers.contract';

// The gateway vectors represent metadata maps as JSON objects with text keys.
function validCustomValue(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (typeof value === 'string')
    return Buffer.byteLength(value) <= CIP179_CHUNK_BYTES;
  if (typeof value === 'number' || typeof value === 'bigint')
    return integer.safeParse(value).success;
  if (value instanceof Uint8Array) return value.length <= CIP179_CHUNK_BYTES;
  if (Array.isArray(value))
    return value.every((item) => validCustomValue(item, depth + 1));
  if (value instanceof Map)
    return Array.from(value.entries()).every(
      ([key, item]) =>
        validCustomValue(key, depth + 1) && validCustomValue(item, depth + 1),
    );
  if (
    !value ||
    typeof value !== 'object' ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return false;
  return Object.entries(value).every(
    ([key, item]) =>
      validCustomValue(key, depth + 1) && validCustomValue(item, depth + 1),
  );
}

type ExactInteger = number | string | bigint;
type Grid = { min: ExactInteger; max: ExactInteger; step: ExactInteger | null };
type Scale = ({ kind: 'numeric' } & Grid) | { kind: 'labels'; count: number };

export type SurveyAnswerRule = { question: number; required: boolean } & (
  | { tag: 0 }
  | { tag: 1; optionCount: number }
  | { tag: 2 | 3; optionCount: number; min: number; max: number }
  | ({ tag: 4 } & Grid)
  | { tag: 5; optionCount: number; budget: ExactInteger }
  | { tag: 6; optionCount: number; scale: Scale; requireAll: boolean }
);

const small = z.number().int().min(0).max(0x7fff_ffff);
const maxArgument = 18_446_744_073_709_551_615n;
const integer = z
  .union([
    z.number().int(),
    z.string().regex(/^-?(?:0|[1-9]\d{0,19})$/),
    z.bigint(),
  ])
  .transform((value) => BigInt(value))
  .refine((value) => value >= -maxArgument - 1n && value <= maxArgument);
export { integer as surveyInteger };
const pair = (value: typeof integer) => z.tuple([small, value]);
const answers = z.array(
  z.union([
    z.tuple([
      z.literal(0),
      small,
      z.unknown().refine((value) => validCustomValue(value)),
    ]),
    z.tuple([z.literal(1), small, small]),
    z.tuple([z.literal(2), small, z.array(small)]),
    z.tuple([z.literal(3), small, z.array(small).min(1)]),
    z.tuple([z.literal(4), small, integer]),
    z.tuple([
      z.literal(5),
      small,
      z.array(pair(integer.refine((value) => value >= 0n))).min(1),
    ]),
    z.tuple([z.literal(6), small, z.array(pair(integer)).min(1)]),
  ]),
);
type Answer = z.infer<typeof answers>[number];

function onGrid(value: bigint, grid: Grid) {
  const step = grid.step === null ? null : BigInt(grid.step);
  return (
    step === null || (step > 0n && (value - BigInt(grid.min)) % step === 0n)
  );
}

function inRange(value: bigint, { min, max }: Grid) {
  return value >= BigInt(min) && value <= BigInt(max);
}

function optionsFit(options: readonly number[], count: number) {
  return (
    new Set(options).size === options.length &&
    options.every((option) => option < count)
  );
}

function ratingFits(value: bigint, scale: Scale) {
  return scale.kind === 'labels'
    ? value >= 0n && value < BigInt(scale.count)
    : inRange(value, scale) && onGrid(value, scale);
}

function itemProblem(answer: Answer, rule: SurveyAnswerRule) {
  const [tag, , value] = answer;
  switch (tag) {
    case 0:
      return rule.tag === 0 ? null : 'wrong_answer_tag';
    case 1:
      if (rule.tag !== 1) return 'wrong_answer_tag';
      return value >= rule.optionCount ? 'invalid_option' : null;
    case 2:
    case 3:
      if (rule.tag !== tag) return 'wrong_answer_tag';
      if (!optionsFit(value, rule.optionCount)) return 'invalid_option';
      return value.length < rule.min || value.length > rule.max
        ? 'selection_count'
        : null;
    case 4:
      if (rule.tag !== 4) return 'wrong_answer_tag';
      if (!inRange(value, rule)) return 'numeric_out_of_range';
      return onGrid(value, rule) ? null : 'numeric_step';
    case 5:
      if (rule.tag !== 5) return 'wrong_answer_tag';
      if (
        !optionsFit(
          value.map(([option]) => option),
          rule.optionCount,
        )
      )
        return 'invalid_option';
      return value.reduce((sum, [, points]) => sum + points, 0n) ===
        BigInt(rule.budget)
        ? null
        : 'points_budget';
    case 6:
      if (rule.tag !== 6) return 'wrong_answer_tag';
      if (
        !optionsFit(
          value.map(([option]) => option),
          rule.optionCount,
        )
      )
        return 'invalid_option';
      if (!value.every(([, rating]) => ratingFits(rating, rule.scale)))
        return 'rating_out_of_scale';
      return rule.requireAll && value.length !== rule.optionCount
        ? 'rating_incomplete'
        : null;
  }
}

/** First refusal, in gateway answers_problem order, for trusted rules and tagged CIP-179 answer tuples. */
export function surveyAnswersProblem(
  input: unknown,
  rules: readonly SurveyAnswerRule[],
) {
  const parsed = answers.safeParse(input);
  if (!parsed.success) return 'answer_shape_mismatch';
  const seen = new Set(parsed.data.map(([, question]) => question));
  if (seen.size !== parsed.data.length) return 'duplicate_question';
  const byQuestion = new Map(rules.map((rule) => [rule.question, rule]));
  for (const answer of parsed.data) {
    const rule = byQuestion.get(answer[1]);
    if (!rule) return 'unknown_question';
    const problem = itemProblem(answer, rule);
    if (problem) return problem;
  }
  if (rules.some((rule) => rule.required && !seen.has(rule.question)))
    return 'missing_required';
  return seen.size === 0 ? 'no_answers' : null;
}
