import { z } from 'zod';
import axiosInstance from '@/services/axiosInstance';

const count = z.number().int().nonnegative();
const threshold = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('required'),
    yesNeeded: count,
    denominator: count,
    quorum: z.number().min(0).max(1),
  }),
  z.object({ kind: z.literal('below-minimum'), active: count, minimum: count }),
  z.object({ kind: z.literal('not-required') }),
  z.object({ kind: z.literal('unavailable') }),
]);
const committeeReview = z.object({
  epoch: count,
  threshold,
  counts: z.object({ yes: count, no: count, abstain: count }),
  members: z.array(
    z.object({
      credential: z.string().min(1),
      name: z.string().nullable(),
      own: z.boolean(),
      vote: z
        .object({
          choice: z.enum(['yes', 'no', 'abstain']),
          date: z.iso.datetime().nullable(),
          rationale: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
});
export type CommitteeReview = z.infer<typeof committeeReview>;

export async function getCommitteeReview(action: string, signal?: AbortSignal) {
  const { data } = await axiosInstance.get(
    `/voting-center/actions/${encodeURIComponent(action)}/committee-review`,
    { signal },
  );
  return committeeReview.parse(data);
}
