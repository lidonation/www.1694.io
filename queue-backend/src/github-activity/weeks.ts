export const DAY = 86_400_000;
const WEEK = 7 * DAY;

export type Weeks = { first: Date; count: number };

/** The 52 weeks up to and including the one `now` is in. A week starts on Monday, 00:00 UTC. */
export function lastWeeks(now: Date): Weeks {
  const count = 52;
  const midnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const monday = midnight - ((now.getUTCDay() + 6) % 7) * DAY;
  return { first: new Date(monday - (count - 1) * WEEK), count };
}

/** Which of the weeks a moment is in, counted from 0. Undefined outside all of them. */
export function weekOf(at: string, { first, count }: Weeks) {
  const week = Math.floor((Date.parse(at) - first.valueOf()) / WEEK);
  return week >= 0 && week < count ? week : undefined;
}
