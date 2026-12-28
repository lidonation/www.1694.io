import { urls } from '@/constants/urls';
import { z } from 'zod';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const index = z.number().int().min(0).max(65535);
const count = z.number().int().nonnegative();
const anchor = z.object({ url: z.string(), hash });
const cbor = z.string().regex(/^(?:[0-9a-f]{2})+$/);
const question = z.object({
  question_index: index,
  type_tag: z.number().int(),
  required: z.boolean(),
  prompt: z.string().nullish(),
  options: z.array(z.string()).nullable(),
  option_count: index.nullable(),
  spec: z.record(z.string(), z.unknown()).optional(),
});
export const surveyDetail = z.object({
  tx_hash: hash,
  survey_index: index,
  slot: count.optional(),
  epoch: count.optional(),
  owner_proven: z.boolean().optional(),
  question_count: count.optional(),
  question_types: z.array(count).optional(),
  answers_counted: count.optional(),
  padding_size: count.nullish(),
  spec_version: z.number().int().nullable(),
  valid: z.boolean(),
  status: z
    .enum(['open', 'sealed', 'closed', 'cancelled', 'invalid', 'unsupported'])
    .optional(),
  invalid_reason: z.string().nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  eligible_roles: z.array(z.number().int()).nullable(),
  end_epoch: count.nullable(),
  closes_at: count.nullable(),
  submission_mode: z.number().int().nullable(),
  drand_round: count.nullish(),
  reveal_status: z
    .enum([
      'waiting',
      'opening',
      'opened',
      'drand_unavailable',
      'unsupported_chain',
    ])
    .nullish(),
  drand_chain_hash: hash.nullish(),
  final: z.boolean().optional(),
  answers_received: count.optional(),
  owner: z.object({ kind: z.number().int(), hash: z.string() }).nullable(),
  owner_name: z.string().nullish(),
  source: z.enum(['cip179', 'voting-center', 'govtool']),
  /** The action a Voting Center survey's content document names. */
  action_ref: z.string().nullish(),
  /** That action's own name, once the API could read it. */
  action_title: z.string().nullish(),
  linked_actions: z.array(
    z.object({ tx_hash: hash, index, valid: z.boolean() }),
  ),
  content_anchor: anchor.nullable(),
  cancellation: z.object({ tx_hash: hash, slot: count }).nullable(),
  questions: z.array(question),
  payload_cbor: cbor.optional(),
  raw_payload: z.object({ payload_cbor: cbor }).optional(),
});
const detailEnvelope = z.object({ data: surveyDetail, epoch: count });
const presentationSchema = z.object({
  status: z.literal('verified'),
  document: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    questions: z.array(
      z.object({ prompt: z.string(), options: z.array(z.string()).nullish() }),
    ),
  }),
});
export type Survey = z.infer<typeof surveyDetail>;
export type SurveyQuestion = z.infer<typeof question>;
export type SurveyPresentation =
  z.infer<typeof presentationSchema> | { status: 'unavailable' | 'mismatch' };
export type SurveyPageRead =
  | {
      kind: 'ok';
      survey: Survey;
      epoch: number;
      presentation: SurveyPresentation;
    }
  | { kind: 'not-found' | 'unavailable' };

export function canInterpretSurvey(survey: Survey) {
  return (
    survey.spec_version === 5 &&
    survey.valid &&
    !survey.invalid_reason &&
    survey.status !== 'invalid' &&
    survey.status !== 'unsupported'
  );
}

export function surveyReference(tx: string, position: string) {
  const parsedTx = hash.safeParse(tx.toLowerCase());
  const parsedIndex = index.safeParse(Number(position));
  if (!parsedTx.success || !parsedIndex.success || !/^\d{1,5}$/.test(position))
    return null;
  return `${parsedTx.data}/${parsedIndex.data}`;
}

async function get(path: string, timeout = 5000) {
  const base = urls.baseServerUrl.replace(/\/$/, '');
  const url = new URL(`${base}${path}`);
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new Error('Invalid survey API origin');
  return fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeout),
  });
}

async function readPresentation(
  path: string,
  survey: Survey,
): Promise<SurveyPresentation> {
  try {
    const response = await get(`${path}/presentation`);
    if (!response.ok) return { status: 'unavailable' };
    const value: unknown = await response.json();
    if (z.object({ status: z.literal('mismatch') }).safeParse(value).success)
      return { status: 'mismatch' };
    const parsed = presentationSchema.safeParse(value);
    if (
      parsed.success &&
      parsed.data.document.questions.length === survey.questions.length &&
      survey.questions.every((q) => {
        const external = parsed.data.document.questions[q.question_index];
        return (
          external?.prompt.trim() &&
          (external.options?.length ?? 0) === (q.option_count ?? 0) &&
          !external.options?.some((label) => !label.trim())
        );
      })
    )
      return parsed.data;
  } catch {
    // The verified definition still works by question and option number.
  }
  return { status: 'unavailable' };
}

/**
 * True only when the API answers in time that the survey does not exist.
 * `reference` comes from `surveyReference()`. The page waits for this answer
 * before it can show its placeholder, so a slow read is given up early.
 */
export async function isSurveyMissing(reference: string): Promise<boolean> {
  try {
    const response = await get(`/surveys/${reference}`, 1000);
    await response.body?.cancel();
    return response.status === 404;
  } catch {
    return false;
  }
}

export async function readSurvey(
  tx: string,
  position: string,
): Promise<SurveyPageRead> {
  const ref = surveyReference(tx, position);
  if (!ref) return { kind: 'not-found' };
  const path = `/surveys/${ref}`;
  try {
    const response = await get(path);
    if (response.status === 404) return { kind: 'not-found' };
    if (!response.ok) return { kind: 'unavailable' };
    const body: unknown = await response.json();
    const parsed = detailEnvelope.safeParse(body);
    if (!parsed.success) return { kind: 'unavailable' };
    const { data: survey, epoch } = parsed.data;
    if (`${survey.tx_hash}/${survey.survey_index}` !== ref)
      return { kind: 'unavailable' };
    return {
      kind: 'ok',
      survey,
      epoch,
      presentation:
        canInterpretSurvey(survey) && survey.content_anchor
          ? await readPresentation(path, survey)
          : { status: 'unavailable' },
    };
  } catch {
    return { kind: 'unavailable' };
  }
}
