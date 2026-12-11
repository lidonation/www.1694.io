import { z } from 'zod';

/** A build never accepts transaction bytes, a script, a rationale or survey authority. */
export const teamVoteBuild = z.strictObject({
  revision: z.number().int().nonnegative().max(2147483645),
  includeSurvey: z.boolean().default(true),
  namedSigners: z
    .array(z.string().regex(/^[0-9a-f]{56}$/))
    .max(100)
    .default([]),
});
export type TeamVoteBuild = z.infer<typeof teamVoteBuild>;
export type TeamSubmissionState =
  'pending' | 'submitted' | 'confirmed' | 'rejected' | 'expired';
