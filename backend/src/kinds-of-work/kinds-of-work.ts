/** What most of the money pays for (spec 939, "Kinds of work"). When two fit equally, the first here is taken. */
export const KINDS_OF_WORK = [
  'core-protocol',
  'developer-tools',
  'wallets-apps',
  'research',
  'governance',
  'community-events',
  'markets',
  'grant-programmes',
  'other',
] as const;
export type KindOfWork = (typeof KINDS_OF_WORK)[number];

/** A tracked project, a treasury withdrawal that is not enacted yet, or an open budget proposal. */
export const WORK_SUBJECTS = ['project', 'action', 'proposal'] as const;
export type WorkSubject = (typeof WORK_SUBJECTS)[number];
