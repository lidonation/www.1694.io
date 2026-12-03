import { z } from 'zod';
import { governanceTallySchema } from '@/services/cycleSummary.schema';

const epoch = z.number().int().nonnegative().nullable().optional();
const point = z.object({ epoch, date: z.string().nullable().optional() });
export const mandateActionSchema = z.discriminatedUnion('availability', [
  z.object({
    availability: z.literal('not imported'),
    id: z.string().min(1),
    reason: z.string(),
  }),
  z.object({
    availability: z.literal('imported'),
    action: z.object({
      id: z.string().min(1),
      txHash: z.string().regex(/^[a-f0-9]{64}$/),
      certIndex: z.number().int().min(0).max(65535),
      governanceType: z.string(),
      title: z.string().nullable().optional(),
      status: z.string(),
      expirationEpoch: epoch,
      enactedEpoch: epoch,
      withdrawalTotalLovelace: z.string().regex(/^\d+$/).nullable().optional(),
      lifecycle: z.object({ submission: point, end: point }).optional(),
      ...governanceTallySchema.partial().shape,
    }),
  }),
]);
export type MandateAction = z.infer<typeof mandateActionSchema>;

export function mandateFromRecord(record: unknown): unknown {
  return record && typeof record === 'object' && 'mandateAction' in record
    ? record.mandateAction
    : null;
}
