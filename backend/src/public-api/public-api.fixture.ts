import type { PublicApiHttpOptions } from './public-api.http';

/** Switched on, without a limit and without counts: for tests of something else. */
export const openGuards: Pick<
  PublicApiHttpOptions,
  'isOn' | 'limiter' | 'usage'
> = {
  isOn: () => Promise.resolve(true),
  limiter: { count: () => Promise.resolve({ wait: 0, windows: [] }) },
  usage: { record: () => {} },
};
