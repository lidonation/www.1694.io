import { z } from 'zod';

/** In the order of spec 939, "Kinds of work": when two fit equally, the first is taken. */
export const kindOfWorkSchema = z.enum([
  'core-protocol',
  'developer-tools',
  'wallets-apps',
  'research',
  'governance',
  'community-events',
  'markets',
  'grant-programmes',
  'other',
]);
export type KindOfWork = z.infer<typeof kindOfWorkSchema>;
