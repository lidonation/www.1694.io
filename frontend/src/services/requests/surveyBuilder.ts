import { z } from 'zod';
import type { SurveyAnswerDraft } from '@/components/surveys/surveyAnswerDraft';
import type { FeeChoice } from '@/lib/cardano/votingCenterFees';
import type { SurveyDraft } from '@/lib/surveyBuilder';
import axios from '@/services/axiosInstance';

const size = z.object({
  size: z.number().int().positive(),
  max: z.number().int().positive(),
  external: z.boolean(),
});
const epoch = z.number().int().nonnegative();
const owner = z.string().regex(/^[0-9a-f]{56}$/);
const lovelace = z.string().regex(/^\d+$/);
const review = size.extend({
  fits: z.boolean(),
  owner,
  endEpoch: epoch,
  submitActionInEpoch: epoch.optional(),
  feeLovelace: lovelace.nullable(),
  externalBytes: epoch,
});
const feeDraft = z.object({
  txHash: z.string().regex(/^[0-9a-f]{64}$/),
  unsignedTx: z.string().regex(/^(?:[0-9a-f]{2})+$/i),
  feeLovelace: lovelace,
});
const answerTransaction = feeDraft
  .extend({ mode: z.enum(['self-pay', 'sponsored']) })
  .and(
    z.discriminatedUnion('signing', [
      z.object({ signing: z.literal('wallet') }),
      z.object({ signing: z.literal('offline'), batchId: z.uuid() }),
    ]),
  );
const transaction = feeDraft
  .extend({ mode: z.literal('self-pay') })
  .and(
    z.discriminatedUnion('signing', [
      z.object({ signing: z.literal('wallet') }),
      z.object({ signing: z.literal('offline'), batchId: z.uuid() }),
    ]),
  );
const build = transaction.and(
  z.object({
    size,
    owner,
    endEpoch: epoch,
    submitActionInEpoch: epoch.optional(),
  }),
);
export type SurveyAnswerTransaction = z.infer<typeof answerTransaction>;
export type SurveyMeasure = z.infer<typeof review>;
export type SurveyTransaction = z.infer<typeof transaction>;
export type SurveyBuild = z.infer<typeof build>;

export async function cancelSurvey(
  tx: string,
  index: number,
  payment: FeeChoice,
) {
  const { data } = await axios.post(`/surveys/${tx}/${index}/cancel/build`, {
    payment,
  });
  return transaction.parse(data);
}

export async function measureSurvey(
  survey: SurveyDraft,
  payment: FeeChoice,
  signal: AbortSignal,
) {
  const { data } = await axios.post(
    '/surveys/size',
    { survey, payment },
    { signal },
  );
  return review.parse(data);
}

export async function buildSurvey(survey: SurveyDraft, payment: FeeChoice) {
  const { data } = await axios.post('/surveys/build', { survey, payment });
  return build.parse(data);
}

export async function buildSurveyAnswer(
  tx: string,
  index: number,
  draft: SurveyAnswerDraft,
  payment: FeeChoice | { offlineAddress: string; donationLovelace?: string },
  signing: 'wallet' | 'offline' = 'wallet',
) {
  const { data } = await axios.post(`/surveys/${tx}/${index}/answer/build`, {
    role: draft.identity.role,
    credential: draft.identity.credential,
    answers: draft.answers,
    rationale: draft.rationale,
    payment,
    ...(signing === 'offline' ? { signing } : {}),
  });
  const parsed = answerTransaction.parse(data);
  const mode = 'mode' in payment ? payment.mode : 'self-pay';
  if (parsed.mode !== mode) throw new Error('unexpected_fee_mode');
  return parsed;
}
