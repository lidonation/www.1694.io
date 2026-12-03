import { z } from 'zod';
import { nonNegativeIntLike } from '../common/validation/primitives';

const epoch = nonNegativeIntLike.pipe(z.number().max(2147483647));
export const treasuryQuerySchema = z
  .object({
    from: epoch.optional(),
    to: epoch.optional(),
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from <= q.to, {
    path: ['from'],
    message: 'First epoch must not be after last epoch',
  });
export type TreasuryQuery = z.output<typeof treasuryQuerySchema>;

/** Shared epoch query validation for analytics tabs. */
export const analyticsPeriodQuerySchema = treasuryQuerySchema;
export type AnalyticsPeriodQuery = TreasuryQuery;
