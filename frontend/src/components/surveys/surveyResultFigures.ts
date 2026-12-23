import { z } from 'zod';
import {
  fraction,
  tallyCount,
  tallyNumber,
  type SurveyCount,
  type TallyQuestion,
  type TallyRole,
} from '@/services/requests/getSurveyTally';

export type ResultDefinition = {
  question_index: number;
  prompt?: string | null;
  options?: readonly string[] | null;
  option_count?: number | null;
  spec?: Record<string, unknown>;
};

const optionIndex = z.string().regex(/^(0|[1-9]\d{0,9})$/);
const counts = z.record(optionIndex, tallyCount);
const points = z.record(
  optionIndex,
  z.union([tallyCount, z.string().regex(/^\d{1,40}$/)]),
);
const rating = z.object({
  count: tallyCount,
  distribution: z.record(z.string().regex(/^-?\d{1,40}$/), tallyCount),
  summary: z.union([
    z.object({ mean: z.number().finite() }),
    z.object({ median_level: tallyNumber }),
  ]),
});
const shapes = [
  z.object({}),
  z.object({ option_counts: counts }),
  z.object({ option_counts: counts, none_selected: tallyCount }),
  z.object({
    first_preferences: counts,
    ranked_by: counts,
    pairwise: z.record(optionIndex, counts),
  }),
  z.object({
    count: tallyCount,
    median: tallyNumber.nullable(),
    q1: tallyNumber.nullable(),
    q3: tallyNumber.nullable(),
    lowest: tallyNumber.nullable(),
    highest: tallyNumber.nullable(),
    histogram: z
      .array(
        z.object({
          lowest: tallyNumber,
          highest: tallyNumber,
          count: tallyCount,
        }),
      )
      .max(20),
  }),
  z.object({ points_total: points, givers: counts }),
  z.object({ options: z.record(optionIndex, rating) }),
] as const;

export function resultFigures(question: TallyQuestion) {
  const { type_tag: tag, figures } = question;
  switch (tag) {
    case 0:
      return { tag };
    case 1:
      return { tag, ...shapes[1].parse(figures) };
    case 2:
      return { tag, ...shapes[2].parse(figures) };
    case 3:
      return { tag, ...shapes[3].parse(figures) };
    case 4:
      return { tag, ...shapes[4].parse(figures) };
    case 5:
      return { tag, ...shapes[5].parse(figures) };
    case 6:
      return { tag, ...shapes[6].parse(figures) };
    default:
      throw new Error('Unsupported survey question type');
  }
}

export function tryFigures(question: TallyQuestion) {
  try {
    return resultFigures(question);
  } catch {
    return null;
  }
}

export function optionIds(
  definition: ResultDefinition,
  observed: Record<string, unknown>,
) {
  const ids = new Set(Object.keys(observed).map(Number));
  // External definitions can declare billions of options. Only enumerate known
  // labels, or a small declared set when labels are missing.
  const declared = definition.option_count ?? 0;
  const known = definition.options?.length ?? (declared <= 100 ? declared : 0);
  for (let i = 0; i < known; i++) ids.add(i);
  return [...ids].sort((a, b) => a - b);
}

// The options with the highest score; none when nothing scored.
export function leaders(scores: Record<string, number>) {
  const best = Math.max(0, ...Object.values(scores));
  return best > 0
    ? Object.keys(scores).filter((id) => scores[id] === best)
    : [];
}

const weightSources = [
  'drep_voting_power',
  'pool_active_stake',
  null,
  'stakeholder_stake',
] as const;

export const canWeighRole = (role: number) => Boolean(weightSources[role]);

// The weighted figures for the chosen count, only when their source matches the role.
export function questionWeighting(
  row: TallyRole,
  question: TallyQuestion,
  count: SurveyCount,
) {
  const { weighting } = question;
  return row.weighted &&
    weighting &&
    question.type_tag !== 0 &&
    weighting.measure === count &&
    weightSources[row.role] === weighting.source
    ? weighting
    : undefined;
}

function ratingLabels(definition: ResultDefinition): unknown[] {
  const scale = definition.spec?.scale;
  return scale &&
    typeof scale === 'object' &&
    'labels' in scale &&
    Array.isArray(scale.labels)
    ? scale.labels
    : [];
}

export function levelName(
  definition: ResultDefinition,
  level: number | string,
) {
  const label = ratingLabels(definition)[Number(level)];
  return typeof label === 'string' ? label : null;
}

// The lowest and highest rating a scale allows, when it says so.
function ratingBounds(definition: ResultDefinition) {
  const labels = ratingLabels(definition).length;
  if (labels) return { low: 0, high: labels - 1, step: 1 };
  const scale = definition.spec?.scale;
  if (!scale || typeof scale !== 'object') return null;
  if ('count' in scale) {
    const count = Number(scale.count);
    return count >= 2 ? { low: 0, high: count - 1, step: 1 } : null;
  }
  if (!('min' in scale && 'max' in scale)) return null;
  const low = Number(scale.min);
  const high = Number(scale.max);
  return Number.isFinite(low) && high > low ? { low, high, step: 0 } : null;
}

// How full to draw a rating bar: its place on the scale, or against the
// highest-rated option when the scale has no usable bounds. Level scales start
// at one step, so the lowest level still shows.
export function ratingRatio(
  definition: ResultDefinition,
  value: number,
  highest: number,
) {
  const bounds = ratingBounds(definition);
  if (bounds) {
    const { low, high, step } = bounds;
    return (value - low + step) / (high - low + step);
  }
  return highest > 0 ? value / highest : 0;
}

export function fractionNumber(value: z.infer<typeof fraction> | undefined) {
  if (!value) return null;
  const scale = BigInt(1_000_000);
  const numerator = BigInt(value.numerator);
  const denominator = BigInt(value.denominator);
  const absolute = numerator < BigInt(0) ? -numerator : numerator;
  const rounded = (absolute * scale + denominator / BigInt(2)) / denominator;
  return ((numerator < BigInt(0) ? -1 : 1) * Number(rounded)) / Number(scale);
}
