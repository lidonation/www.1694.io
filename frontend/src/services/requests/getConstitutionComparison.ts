import { z } from 'zod';
import { constitutionVersionSchema } from '@/lib/constitutionHistory';
import { constitutionBlockSchema } from './getConstitutionText';
import { getPublicJson } from './getPublicJson';

const version = constitutionVersionSchema.extend({
  textCheck: z.enum(['match', 'mismatch', 'unreachable']),
  textSource: z.string().nullable(),
});
const location = z.object({
  slug: z.string(),
  heading: z.string().nullable(),
  part: z.object({
    slug: z.string(),
    label: z.string(),
    title: z.string().nullable(),
  }),
});
const changeNumber = z.number().int().positive().optional();
const run = z.object({
  kind: z.enum(['equal', 'added', 'removed']),
  text: z.string(),
  changeNumber,
});
const block = z.object({
  before: constitutionBlockSchema.nullable(),
  after: constitutionBlockSchema.nullable(),
  runs: z.array(run),
});
const section = location.extend({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(['same', 'changed', 'added', 'removed', 'moved']),
  moved: z.boolean(),
  was: location.nullable(),
  wordingNowIn: location.nullable(),
  changeNumber,
  blocks: z.array(block),
});
const count = z.number().int().nonnegative();
const response = z.object({
  state: z.enum(['compared', 'same_version', 'no_differences', 'unavailable']),
  from: version,
  to: version,
  unavailable: z.array(z.enum(['from', 'to'])),
  counts: z.object({
    changed: count,
    added: count,
    removed: count,
    moved: count,
  }),
  changeCount: count,
  sections: z.array(section),
});

export type ComparisonLocation = z.infer<typeof location>;
export type ComparisonRun = z.infer<typeof run>;
export type ComparisonBlock = z.infer<typeof block>;
export type ComparisonSection = z.infer<typeof section>;
export type ComparisonResult = z.infer<typeof response>;

export async function getConstitutionComparison(from: string, to: string) {
  const result = await getPublicJson<ComparisonResult>(
    'constitution/compare',
    response,
    { from, to },
  );
  return result?.from.id === from && result.to.id === to ? result : undefined;
}
