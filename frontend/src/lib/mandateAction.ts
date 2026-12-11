import { z } from 'zod';
import { governanceTally } from '@/services/governanceTally.schema';

const epoch = z.number().int().nonnegative().nullable().optional();
const point = z.object({ epoch, date: z.string().nullable().optional() });
export const mandateActionSchema = z.discriminatedUnion('availability', [
  z.object({
    availability: z.literal('not imported'),
    id: z.string().min(1),
    reason: z.string(),
  }),
  z.object({
    availability: z.literal('unavailable'),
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
      ...governanceTally.partial().shape,
    }),
  }),
]);
export type MandateAction = z.infer<typeof mandateActionSchema>;

export const mandateActionField = z.unknown().transform((value) => {
  if (value === null || value === undefined) return null;
  const parsed = mandateActionSchema.safeParse(value);
  return parsed.success ? parsed.data : { availability: 'unreadable' as const };
});
export type MandateActionField = z.output<typeof mandateActionField>;
