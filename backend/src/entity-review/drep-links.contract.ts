import { z } from 'zod';
import { evidenceUrlSchema, reviewTextSchema } from './action-ties.contract';

/** A credential's ID in either spelling; the automatic voting options are not DReps. */
const drepId = z
  .string()
  .trim()
  .max(128)
  .regex(/^drep(?:_script)?1[a-z0-9]+$/);

export const linkDRepSchema = z.strictObject({
  drepId,
  statement: reviewTextSchema,
  evidenceUrl: evidenceUrlSchema,
});
export type LinkDRep = z.infer<typeof linkDRepSchema>;
export const unlinkDRepParamsSchema = z.object({ drepId });
