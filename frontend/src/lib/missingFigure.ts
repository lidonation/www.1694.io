import { z } from 'zod';

/** Why a proposal has no amount. A missing amount is never zero. */
export const missingFigure = z.object({
  availability: z.enum([
    'not published',
    'not imported',
    'not awarded',
    'not applicable',
  ]),
  reason: z.string(),
});
export type MissingAvailability = z.infer<typeof missingFigure>['availability'];
