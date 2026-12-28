import { z } from 'zod';
import { cycleSchema } from './funding-groups.schema';

const text = z.string().trim().min(1);

/** Cycles that list a group's treasury withdrawal and the agreements it paid for. */
export const agreementCycleSeedSchema = z.object({
  readAt: z.iso.date(),
  group: text,
  cycles: z.array(
    cycleSchema.refine(
      (c) =>
        'proposalList' in c &&
        c.proposalList.rows.length > 0 &&
        c.proposalList.rows.every((r) => r.agreement || r.action),
      'Every row is an agreement or a treasury withdrawal',
    ),
  ),
});
export type AgreementCycleSeed = z.infer<typeof agreementCycleSeedSchema>;
