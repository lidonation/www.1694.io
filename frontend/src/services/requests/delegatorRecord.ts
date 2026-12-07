import { z } from 'zod';
import { actionTypes } from '@/lib/governanceActionParams';
import axiosInstance from '@/services/axiosInstance';
import { choice } from './votingCenter';

export const recordStatuses = [
  'matched',
  'different',
  'didNotVote',
  'waiting',
] as const;
export type RecordStatus = (typeof recordStatuses)[number];
const count = z.number().int().nonnegative();
const period = z.object({
  id: z.string(),
  drep: z.string(),
  name: z.string().nullable(),
  fromEpoch: count,
  toEpoch: count.nullable(),
  counts: z.record(z.enum(recordStatuses), count),
});
export const delegatorRecord = z
  .object({
    credential: z.string(),
    currentPeriod: z.string(),
    periods: z.array(period),
    actions: z.array(
      z.object({
        action: z.string(),
        period: z.string(),
        title: z.string().nullable(),
        type: z.enum(actionTypes).nullable().catch(null),
        closesAt: z.string().nullable(),
        answer: choice,
        vote: choice.nullable(),
        status: z.enum(recordStatuses),
        rationale: z.string().nullable(),
      }),
    ),
  })
  .refine(({ currentPeriod, periods, actions }) => {
    const ids = new Set(periods.map((p) => p.id));
    return (
      ids.size === periods.length &&
      ids.has(currentPeriod) &&
      actions.every((a) => ids.has(a.period))
    );
  });
export type DelegatorRecord = z.infer<typeof delegatorRecord>;

export async function getDelegatorRecord(
  credential: string,
  signal?: AbortSignal,
) {
  const { data } = await axiosInstance.get('/voting-center/record', { signal });
  const record = delegatorRecord.parse(data);
  if (credential !== record.credential)
    throw new Error('Governance session changed');
  return record;
}
