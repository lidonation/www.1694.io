import { z } from 'zod';
import { cycleSchema } from './funding-groups.schema';

const text = z.string().trim().min(1);

/** Rounds in which a DAO's members voted on each other's funding requests. */
export const memberRoundSeedSchema = z.object({
  readAt: z.iso.date(),
  group: text,
  cycles: z.array(
    cycleSchema.refine(
      (c) =>
        c.proposalList?.rows.length > 0 &&
        c.proposalList.rows.every((r) => r.memberRequest),
      { message: 'A member round lists requests, each with its member vote' },
    ),
  ),
});
export type MemberRoundSeed = z.infer<typeof memberRoundSeedSchema>;
