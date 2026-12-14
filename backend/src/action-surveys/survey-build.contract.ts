import { z } from 'zod';

/** Drand quicknet (spec 26, D9): the only chain a 1694.io survey is sealed against. */
export const QUICKNET_CHAIN_HASH =
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
export const QUICKNET_GENESIS_TIME = 1692803367;
export const QUICKNET_PERIOD_SECONDS = 3;

const MAX_TEXT_BYTES = 8192;
const MAX_LABEL_BYTES = 1024;
const bytes = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => Buffer.byteLength(value) <= max, `At most ${max} bytes`);
const label = bytes(MAX_LABEL_BYTES).pipe(z.string().min(1));
const integer = z.number().int().min(Number.MIN_SAFE_INTEGER);
const prompt = bytes(MAX_TEXT_BYTES);
const options = z.array(label).max(256);
const base = { prompt, required: z.boolean().optional() };

/**
 * A survey as the builder sends it. The schema bounds sizes and shapes; the
 * CIP-179 rules the gateway judges are checked by `surveyProblem`, so each
 * refusal names the gateway reason it prevents.
 */
export const surveyQuestion = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal(1), ...base, options }),
  z.strictObject({
    type: z.union([z.literal(2), z.literal(3)]),
    ...base,
    options,
    min: integer,
    max: integer,
  }),
  z.strictObject({
    type: z.literal(4),
    ...base,
    min: integer,
    max: integer,
    step: integer.optional(),
  }),
  z.strictObject({ type: z.literal(5), ...base, options, budget: integer }),
  z.strictObject({
    type: z.literal(6),
    ...base,
    options,
    scale: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('numeric'),
        min: integer,
        max: integer,
        step: integer.optional(),
      }),
      z.strictObject({ kind: z.literal('labels'), labels: options }),
    ]),
    requireAll: z.boolean(),
  }),
]);

export const surveyDraft = z
  .strictObject({
    title: bytes(MAX_TEXT_BYTES),
    description: bytes(MAX_TEXT_BYTES),
    roles: z.array(z.number().int()).max(8),
    endEpoch: z.number().int().nonnegative().optional(),
    /** Section 13.2: the end epoch is fixed to the action's expiry. */
    linked: z.boolean().optional(),
    sealed: z
      .strictObject({
        revealRound: z.number().int().positive().optional(),
      })
      .optional(),
    questions: z.array(surveyQuestion).max(128),
  })
  .refine(
    (survey) => (survey.linked === true) !== (survey.endEpoch !== undefined),
    'Give an end epoch, or link the survey to an action',
  );

export const surveyBuildRequest = z.strictObject({
  survey: surveyDraft,
  /** Parsed by the fee service; the creator always pays (D3). */
  payment: z.unknown(),
});

export const surveyCancelRequest = z.strictObject({ payment: z.unknown() });

export type SurveyQuestion = z.infer<typeof surveyQuestion>;
export type SurveyDraft = z.infer<typeof surveyDraft>;
export type SurveyBuildRequest = z.infer<typeof surveyBuildRequest>;
export type SurveyCancelRequest = z.infer<typeof surveyCancelRequest>;

/** The gateway reasons `surveyProblem` prevents, plus the builder's own. */
export type SurveyProblem =
  | 'invalid_roles'
  | 'invalid_question'
  | 'end_epoch_not_future'
  | 'reveal_round_too_early';

export interface SurveySize {
  /** Bytes of the whole transaction as built, with one mock witness per key. */
  size: number;
  /** `max_tx_size` less the witness and fee margin of the fee service. */
  max: number;
  /** True when the text lives in the presentation document on IPFS (D13). */
  external: boolean;
}
