import { z } from 'zod';
import type { Cip179Answer } from './cip179-answers.contract';
import type { SurveyDetail } from './gateway-surveys';
import { surveyInteger, type SurveyAnswerRule } from './survey-answer-rules';

const small = z.number().int().min(0).max(0x7fff_ffff);
const exact = z.string().regex(/^-?(?:0|[1-9]\d{0,19})$/);
const pair = z.tuple([small, exact]);
export const publicAnswerRequest = z.strictObject({
  role: z.enum(['drep', 'stakeholder', 'keyholder']),
  credential: z.string().min(1).max(256),
  payment: z.unknown(),
  rationale: z.string().max(5000).optional(),
  signing: z.enum(['wallet', 'offline']).optional(),
  answers: z
    .array(
      z.union([
        z.tuple([z.literal(1), small, small]),
        z.tuple([z.literal(2), small, z.array(small).max(256)]),
        z.tuple([z.literal(3), small, z.array(small).max(256)]),
        z.tuple([z.literal(4), small, exact]),
        z.tuple([z.literal(5), small, z.array(pair).max(256)]),
        z.tuple([z.literal(6), small, z.array(pair).max(256)]),
      ]),
    )
    .min(1)
    .max(128),
});
export type PublicAnswerRequest = z.infer<typeof publicAnswerRequest>;
export const publicWalletRoleTags = {
  drep: 0,
  stakeholder: 3,
  keyholder: 4,
} as const;

// Gateway limits may be decimal strings. Normalize only definition fields,
// keeping the public answer wire format strict.
const integer = z.preprocess(
  (value) =>
    typeof value === 'string' && /^-?\d{1,20}$/.test(value)
      ? BigInt(value)
      : value,
  surveyInteger,
);
const count = integer.transform(Number).pipe(small);
const gridFields = z.object({
  min: integer,
  max: integer,
  step: integer.nullish(),
});
const grid = gridFields
  .refine(({ min, max, step }) => min <= max && (step ?? 1n) > 0n)
  .transform(({ min, max, step }) => ({ min, max, step: step ?? null }));
const scale = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('numeric') }).passthrough(),
  z.object({ kind: z.literal('labels'), labels: z.array(z.string()).min(2) }),
  z.object({
    kind: z.literal('count'),
    count: count.refine((value) => value >= 2),
  }),
]);

export function publicAnswerRule(
  row: SurveyDetail['questions'][number],
): SurveyAnswerRule | null {
  const { question_index: question, required, type_tag: tag, spec = {} } = row;
  const base = { question, required };
  const optionCount = row.option_count ?? 0;
  switch (tag) {
    case 0:
      return { ...base, tag };
    case 1:
      return optionCount ? { ...base, tag, optionCount } : null;
    case 2:
    case 3: {
      const min = count.safeParse(
        tag === 2 ? spec.minSelections : spec.minRanked,
      );
      const max = count.safeParse(
        tag === 2 ? spec.maxSelections : spec.maxRanked,
      );
      return min.success &&
        max.success &&
        (tag !== 3 || min.data > 0) &&
        min.data <= max.data &&
        max.data <= optionCount
        ? { ...base, tag, optionCount, min: min.data, max: max.data }
        : null;
    }
    case 4: {
      const limits = grid.safeParse(spec);
      return limits.success ? { ...base, tag, ...limits.data } : null;
    }
    case 5: {
      const budget = integer.safeParse(spec.budget);
      return optionCount && budget.success && budget.data >= 0n
        ? { ...base, tag, optionCount, budget: budget.data }
        : null;
    }
    case 6: {
      const parsed = scale.safeParse(spec.scale);
      const all = z.boolean().optional().safeParse(spec.requireAll);
      if (!optionCount || !parsed.success || !all.success) return null;
      const config = parsed.data;
      if (config.kind === 'numeric') {
        const limits = grid.safeParse(config);
        return limits.success
          ? {
              ...base,
              tag,
              optionCount,
              requireAll: all.data ?? false,
              scale: { kind: 'numeric', ...limits.data },
            }
          : null;
      }
      return {
        ...base,
        tag,
        optionCount,
        requireAll: all.data ?? false,
        scale: {
          kind: 'labels',
          count: config.kind === 'labels' ? config.labels.length : config.count,
        },
      };
    }
    default:
      return null;
  }
}

export function publicAnswerItems(
  input: PublicAnswerRequest['answers'],
): Cip179Answer[] {
  return input.map(([type, question, value]) => {
    switch (type) {
      case 1:
        return { type, question, option: value };
      case 2:
      case 3:
        return { type, question, options: value };
      case 4:
        return { type, question, value: BigInt(value) };
      case 5:
      case 6:
        return {
          type,
          question,
          pairs: value.map(([option, n]) => [option, BigInt(n)] as const),
        };
    }
  });
}
