import { z } from 'zod';
import { intLike } from 'src/common/validation';
import { ACTIVITY_LIMIT } from './activity.types';
import { decodeActivityCursor } from './activity.cursor';

const cursor = z
  .string()
  .max(768)
  .refine((value) => {
    try {
      decodeActivityCursor(value);
      return true;
    } catch {
      return false;
    }
  }, 'Malformed activity cursor');
const amount = z
  .string()
  .max(24)
  .regex(/^\d{1,16}(\.\d{1,6})?$/)
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.');
    return (
      BigInt(whole) * 1_000_000n +
      BigInt(fraction.padEnd(6, '0'))
    ).toString();
  });
const base = z.object({
  limit: intLike
    .pipe(z.number().int().min(1))
    .transform((value) => Math.min(value, ACTIVITY_LIMIT))
    .default(7),
  minDelegationAda: amount.optional(),
  groupSmallDelegations: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(false),
  loadDirection: z.enum(['older', 'newer']).default('older'),
  cursor: z.preprocess(
    (value) => (value === '' ? undefined : value),
    cursor.optional(),
  ),
  at: cursor.optional(),
});
export const activityQuerySchema = base.refine(
  (value) => !(value.at && value.cursor),
  { path: ['at'], message: 'Use at or cursor, not both' },
);
export const activityHeadSchema = base
  .extend({ cursor })
  .refine((value) => !value.at, {
    path: ['at'],
    message: 'Head does not accept at',
  });
export type ActivityQuery = z.output<typeof activityQuerySchema>;
export function activityScope(query: ActivityQuery): string {
  return `${query.groupSmallDelegations ? 'grouped' : 'raw'}:${query.minDelegationAda ?? 'all'}`;
}
