import { isAxiosError } from 'axios';
import { z } from 'zod';
import { actionTypes } from '@/lib/governanceActionParams';
import axiosInstance from '@/services/axiosInstance';

const count = z.number().int().nonnegative();
const lovelace = z.string().regex(/^\d+$/);
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const instant = z.string().nullable();
export const choice = z.enum(['yes', 'no', 'abstain']);
export type Choice = z.infer<typeof choice>;

const chainStatus = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('open') }),
  z.object({ kind: z.literal('voted'), vote: choice }),
  z.object({ kind: z.literal('changed'), vote: choice, lean: choice }),
]);
export type ChainStatus = z.infer<typeof chainStatus>;

const queueAction = z.object({
  action: z.string().regex(/^[0-9a-f]{64}#\d{1,5}$/),
  title: z.string().nullable(),
  type: z.enum(actionTypes).nullable().catch(null),
  submittedAt: instant,
  expiryEpoch: count,
  closesAt: instant,
  signals: z.object({
    count,
    yes: count,
    no: count,
    abstain: count,
    lead: choice.nullable(),
    tooClose: z.boolean(),
  }),
  vote: z
    .object({
      choice,
      txHash: hash,
      epoch: count.nullable(),
      castAt: instant,
    })
    .nullable(),
  status: chainStatus,
});
export type QueueAction = z.infer<typeof queueAction>;

export const drepQueue = z.object({
  drep: z.object({
    id: z.string(),
    name: z.string().nullable(),
    /** Null until the gateway serves a delegator count per DRep. */
    delegators: count.nullable(),
    stakeLovelace: lovelace.nullable(),
  }),
  epoch: count,
  actions: z.array(queueAction),
});
export type DrepQueue = z.infer<typeof drepQueue>;

/** The survey reference a vote answers; the server rejects a vote whose reference changed. */
export const surveyRef = z.object({
  txHash: hash,
  index: count,
  source: z.enum(['linked', 'pinned', 'platform']),
});

export const actionReview = queueAction.extend({
  survey: surveyRef
    .extend({ title: z.string().nullable(), endEpoch: count })
    .nullable(),
  treasury: z
    .object({
      withdrawalLovelace: lovelace,
      treasuryLovelace: lovelace.nullable(),
      treasuryEpoch: count.nullable(),
    })
    .nullable(),
});
export type ActionReview = z.infer<typeof actionReview>;

export async function getDrepQueue(signal?: AbortSignal) {
  const { data } = await axiosInstance.get('/voting-center/queue', { signal });
  return drepQueue.parse(data);
}

export async function getActionReview(ref: string, signal?: AbortSignal) {
  const { data } = await axiosInstance.get(
    `/voting-center/actions/${encodeURIComponent(ref)}/review`,
    { signal },
  );
  return actionReview.parse(data);
}

/** The HTTP status of a failed API call; undefined for any other error. */
export function responseStatus(error: unknown) {
  return isAxiosError(error) ? error.response?.status : undefined;
}

/** The API's status for an action that is not live (or unknown): the review shows it as closed. */
export function isClosedAction(error: unknown) {
  return responseStatus(error) === 404;
}
