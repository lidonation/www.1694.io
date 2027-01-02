/** One closed issue, merged pull request or published release; `number` is null for a release. */
export type FinishedWork = {
  repository: string;
  number: number | null;
  title: string;
  url: string;
  /** When it was closed, merged or published. */
  on: string;
};

export type OpenIssue = {
  repository: string;
  number: number;
  title: string;
  url: string;
  updatedAt: string;
};

export type ActionWorkRepository = {
  name: string;
  url: string;
  /** Nobody has checked a suggested link yet. */
  link: 'suggested' | 'confirmed';
  /** Other entities hold it too, so its work is not all theirs. */
  shared: boolean;
  /** When GitHub first stopped showing it. What was read before stays. */
  missingSince: string | null;
  /** Null until the daily job has read it as far back as `since`. */
  read: { at: string; outOfDate: boolean } | null;
};

/** `GET /governance-actions/:id/work`: docs/specs/980-work-done-tab.md. */
export type ActionWork = {
  id: string;
  enactedAt: string;
  /** The first day (UTC) that counts. */
  since: string;
  /** Work between enactment and `since` is left out. */
  shortened: boolean;
  repositories: ActionWorkRepository[];
  /** Pages where a team reports its own progress. Their figures are never copied. */
  progressPages: { name: string; url: string }[];
  /** Null when no repository was read. */
  work: {
    /** The Monday of the week `since` is in. */
    firstWeek: string;
    weeklyCommits: number[];
    totals: {
      commits: number;
      pullRequestsMerged: number;
      issuesClosed: number;
      issuesOpen: number;
      releases: number;
    };
    /** Each list newest first. */
    finished: {
      issues: FinishedWork[];
      pullRequests: FinishedWork[];
      releases: FinishedWork[];
    };
    /** The open issues that changed last; `totals.issuesOpen` counts them all. */
    open: OpenIssue[];
  } | null;
};
