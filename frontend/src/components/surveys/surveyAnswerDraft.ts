import type { GovernanceIdentity } from '@/auth/governanceSession';
import type { SurveyQuestion } from '@/services/requests/surveyDetail';

export const SURVEY_RATIONALE_LIMIT = 5000;

export type AnswerItem =
  | [1, number, number]
  | [2 | 3, number, number[]]
  | [4, number, string]
  | [5 | 6, number, [number, string][]];

export type SurveyAnswerDraft = {
  identity: GovernanceIdentity;
  answers: AnswerItem[];
  skipped: number[];
  rationale?: string;
};

export type QuestionDraft = {
  skipped?: boolean;
  choices?: number[];
  number?: string;
  values?: Partial<Record<number, string>>;
};

type Grid = { min: bigint; max: bigint; step: bigint };
export type AnswerRule = { index: number; required: boolean; count: number } & (
  | { tag: 0 | 1 }
  | { tag: 2 | 3; min: number; max: number }
  | ({ tag: 4 } & Grid)
  | { tag: 5; budget: bigint }
  | { tag: 6; scale: Grid; labels?: string[]; requireAll: boolean }
);

export function exactInteger(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isSafeInteger(value))
    value = String(value);
  if (typeof value !== 'string' || !/^-?\d{1,20}$/.test(value)) return null;
  const parsed = BigInt(value);
  const max = BigInt('18446744073709551615');
  return parsed >= -max - BigInt(1) && parsed <= max ? parsed : null;
}

function grid({ min, max, step }: Record<string, unknown>): Grid | null {
  const low = exactInteger(min);
  const high = exactInteger(max);
  const increment = exactInteger(step ?? 1);
  return low !== null &&
    high !== null &&
    increment !== null &&
    low <= high &&
    increment > 0
    ? { min: low, max: high, step: increment }
    : null;
}

export function parseAnswerRule(question: SurveyQuestion): AnswerRule | null {
  const { question_index: index, required, type_tag: tag } = question;
  const base = { index, required, count: question.option_count ?? 0 };
  const spec = question.spec ?? {};
  const zero = BigInt(0);
  const one = BigInt(1);
  switch (tag) {
    case 0:
      return { ...base, tag };
    case 1:
      return base.count > 0 ? { ...base, tag } : null;
    case 2:
    case 3: {
      const min = exactInteger(tag === 2 ? spec.minSelections : spec.minRanked);
      const max = exactInteger(tag === 2 ? spec.maxSelections : spec.maxRanked);
      return min !== null &&
        max !== null &&
        min >= (tag === 3 ? one : zero) &&
        min <= max &&
        max <= base.count
        ? { ...base, tag, min: Number(min), max: Number(max) }
        : null;
    }
    case 4: {
      const limits = grid(spec);
      if (!limits) return null;
      const { min, max, step } = limits;
      // Normalize to the last reachable value for both the field and the buttons.
      return { ...base, tag, min, max: max - ((max - min) % step), step };
    }
    case 5: {
      const budget = exactInteger(spec.budget);
      return base.count > 0 && budget !== null && budget >= zero
        ? { ...base, tag, budget }
        : null;
    }
    case 6: {
      const scale = spec.scale;
      if (
        !base.count ||
        !scale ||
        typeof scale !== 'object' ||
        !('kind' in scale)
      )
        return null;
      if (spec.requireAll !== undefined && typeof spec.requireAll !== 'boolean')
        return null;
      const common = {
        ...base,
        tag,
        requireAll: spec.requireAll === true,
      } as const;
      if (scale.kind === 'numeric') {
        const limits = grid(scale as Record<string, unknown>);
        return limits && { ...common, scale: limits };
      }
      const labels =
        scale.kind === 'labels' &&
        'labels' in scale &&
        Array.isArray(scale.labels) &&
        scale.labels.every((item): item is string => typeof item === 'string')
          ? scale.labels
          : undefined;
      let count: bigint | null = null;
      if (labels) count = BigInt(labels.length);
      else if (scale.kind === 'count' && 'count' in scale)
        count = exactInteger(scale.count);
      return count !== null && count >= 2
        ? {
            ...common,
            labels,
            scale: { min: zero, max: count - one, step: one },
          }
        : null;
    }
    default:
      return null;
  }
}

export function pointTotal(values: QuestionDraft['values']) {
  return Object.values(values ?? {}).reduce(
    (sum, value) => sum + (exactInteger(value) ?? BigInt(0)),
    BigInt(0),
  );
}

const onGrid = (value: bigint, { min, max, step }: Grid) =>
  value >= min && value <= max && (value - min) % step === BigInt(0);

type ErrorKey =
  | 'requiredAnswer'
  | 'answerMissing'
  | 'customUnavailable'
  | 'invalidOption'
  | 'rankMin'
  | 'rankMax'
  | 'chooseMin'
  | 'chooseMax'
  | 'numericRange'
  | 'numericStep'
  | 'positivePoints'
  | 'pointsLeft'
  | 'pointsOver'
  | 'ratingScale'
  | 'ratingIncomplete';
type Check = {
  answer?: AnswerItem;
  error?: [ErrorKey, Record<string, string | number>?];
};
const refusal = (
  key: ErrorKey,
  values?: Record<string, string | number>,
): Check => ({ error: values ? [key, values] : [key] });

export function checkAnswer(rule: AnswerRule, draft: QuestionDraft): Check {
  const { tag, index, count, required } = rule;
  const missing = () => refusal(required ? 'requiredAnswer' : 'answerMissing');
  if (tag === 0) return required ? refusal('customUnavailable') : {};
  if (draft.skipped) return required ? missing() : {};
  const choices = draft.choices;
  const fits = (options: number[]) =>
    new Set(options).size === options.length &&
    options.every(
      (option) => Number.isInteger(option) && option >= 0 && option < count,
    );
  switch (tag) {
    case 1:
      if (!choices?.length) return missing();
      return choices.length === 1 && fits(choices)
        ? { answer: [tag, index, choices[0]!] }
        : refusal('invalidOption');
    case 2:
    case 3:
      if (!choices) return missing();
      if (!fits(choices)) return refusal('invalidOption');
      if (choices.length < rule.min)
        return refusal(tag === 3 ? 'rankMin' : 'chooseMin', {
          count: rule.min,
        });
      if (choices.length > rule.max)
        return refusal(tag === 3 ? 'rankMax' : 'chooseMax', {
          count: rule.max,
        });
      return {
        answer: [
          tag,
          index,
          tag === 2 ? [...choices].sort((a, b) => a - b) : choices,
        ],
      };
    case 4: {
      const value = exactInteger(draft.number);
      if (!draft.number) return missing();
      if (value === null || value < rule.min || value > rule.max)
        return refusal('numericRange', {
          min: String(rule.min),
          max: String(rule.max),
        });
      if (!onGrid(value, rule)) {
        const low = value - ((value - rule.min) % rule.step);
        const high = low + rule.step;
        return refusal('numericStep', {
          step: String(rule.step),
          low: String(low),
          high: String(high),
        });
      }
      return { answer: [tag, index, String(value)] };
    }
    case 5:
    case 6: {
      const items = Object.entries(draft.values ?? {}).filter(
        ([, value]) => value !== '' && value !== undefined,
      );
      if (!fits(items.map(([option]) => Number(option))))
        return refusal('invalidOption');
      const pairs: [number, string][] = [];
      for (const [option, raw] of items) {
        const value = exactInteger(raw);
        if (tag === 5 && (value === null || value < 0))
          return refusal('positivePoints');
        if (tag === 6 && (value === null || !onGrid(value, rule.scale)))
          return refusal('ratingScale');
        pairs.push([Number(option), String(value)]);
      }
      if (tag === 5) {
        const remaining = rule.budget - pointTotal(draft.values);
        if (remaining !== BigInt(0))
          return refusal(remaining > 0 ? 'pointsLeft' : 'pointsOver', {
            budget: String(rule.budget),
            count: String(remaining > 0 ? remaining : -remaining),
          });
      } else if (rule.requireAll && pairs.length !== count) {
        return refusal('ratingIncomplete', { count: count - pairs.length });
      }
      return pairs.length ? { answer: [tag, index, pairs] } : missing();
    }
  }
}
