import { z } from 'zod';

export const SURVEY_PAGE_SIZE = 100;
export const SURVEY_VERSION = 5;
export type SurveyOrigin = 'cip179' | 'voting-center' | 'govtool';

export const surveyTx = z.string().regex(/^[0-9a-f]{64}$/);
export const credentialHash = z.string().regex(/^[0-9a-f]{56}$/);
export const count = z.number().int().nonnegative();
const decimal = z
  .string()
  .regex(/^(0|[1-9]\d{0,4})$/)
  .transform(Number);
export const surveyIndex = decimal.pipe(count.max(65535));
export const surveyCursor = z.string().regex(/^[A-Za-z0-9._~-]{1,1024}$/);
export const surveyStatus = z.enum([
  'open',
  'closed',
  'cancelled',
  'sealed',
  'invalid',
]);
const bool = z.enum(['true', 'false']);
const role = z.string().regex(/^[0-4]$/);
export const surveyPageQuery = z.strictObject({
  after: surveyCursor.optional(),
});
export const surveyListQuery = surveyPageQuery.extend({
  action: z.string().min(1).max(128).optional(),
  owner: z
    .union([credentialHash, z.array(credentialHash).min(1).max(32)])
    .optional(),
  final: bool.optional(),
  valid: bool.optional(),
  status: surveyStatus.optional(),
  role: role.optional(),
  q: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .refine(
      (value) => Buffer.byteLength(value) <= 256,
      'Search must be at most 256 bytes',
    )
    .optional(),
  order: z.enum(['closing', 'newest', 'answers']).default('closing'),
  /** Only the 1694.io Voting Center's surveys: the platform key as owner. */
  source: z.literal('voting-center').optional(),
  /** Only surveys at least one action validly links. */
  linked: z.literal('true').optional(),
  /** Only surveys owned by a key of a role verified in this browser. */
  mine: z.literal('true').optional(),
});
export const surveyResponsesQuery = surveyPageQuery.extend({
  role: role.optional(),
  credential: credentialHash.optional(),
  counted: bool.optional(),
  latest: bool.optional(),
});

export const surveyTallyQuery = z.strictObject({
  count: z.enum(['stake', 'sqrt']).optional(),
});
export type SurveyTallyQuery = z.infer<typeof surveyTallyQuery>;
export type SurveyWeightMeasure = NonNullable<SurveyTallyQuery['count']>;

export type SurveyListQuery = z.infer<typeof surveyListQuery>;
export type SurveyPageQuery = z.infer<typeof surveyPageQuery>;
export type SurveyResponsesQuery = z.infer<typeof surveyResponsesQuery>;
export type SurveyPresentation =
  | { status: 'verified'; document: unknown }
  | { status: 'unavailable' | 'mismatch'; document: null };
