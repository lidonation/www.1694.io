import type { EntityApp } from './entity-apps';
import type {
  AwardSource,
  AwardSourceSummary,
  EntityAward,
} from './entity-awards.contract';

/** An award linked to a repository or an app. */
export type LinkedAward = {
  /** `suggested`: nobody has checked yet that the award paid for this work. */
  link: 'suggested' | 'confirmed';
  /** Set when the award is linked to this whole organisation, not to the one repository. */
  organisation: string | null;
  source: AwardSource;
  /** The award itself; null while its source cannot be read. */
  award: EntityAward | null;
};

/** A treasury action linked to a repository or an app that is not among the entity's awards. */
export type LinkedRequest = Pick<LinkedAward, 'link' | 'organisation'> & {
  /** `txHash#index`. It can be open, expired or dropped. */
  action: string;
};

/** What GitHub showed at the last reading, on the default branch only. */
export type RepositoryActivity = {
  readAt: string;
  /** Null for an empty repository. */
  defaultBranch: string | null;
  /** Can be older than the 52 weeks. */
  lastCommitAt: string | null;
  /** The Monday (UTC) on which the first of the 52 weeks starts. */
  firstWeek: string;
  weeklyCommits: number[];
  weeklyVersions: number[];
  /** The sum of `weeklyCommits`, by everyone who contributed. */
  commits: number;
};

export type WorkRepository = {
  /** `owner/name`, in lower case until GitHub was read. */
  name: string;
  url: string;
  description: string | null;
  language: string | null;
  /** Other entities work on it too, so its commits are not this entity's. */
  shared: boolean;
  /** When it was first found deleted or private; its figures are from before that. */
  missingSince: string | null;
  /** Null when we have no reading, which is not "no commits". */
  activity: RepositoryActivity | null;
  awards: LinkedAward[];
  /** Empty while the treasury cannot be read: a funded action would look unfunded. */
  requests: LinkedRequest[];
};

export type WorkApp = EntityApp & Pick<WorkRepository, 'awards' | 'requests'>;

/** `not read`: we have nothing from it yet. */
export type WorkSource =
  | {
      availability: 'read';
      readAt: string;
      /** It should have been read again by now, so the figures can be behind. */
      outOfDate: boolean;
    }
  | { availability: 'not read' };

export type FundingSource =
  | (Extract<AwardSourceSummary, { availability: 'read' }> & {
      outOfDate: boolean;
    })
  | Extract<AwardSourceSummary, { availability: 'unavailable' }>;

/** cardano.org's leaderboard for one period, with the name to credit and the date of its figures. */
export type LeaderboardSource =
  | (Extract<WorkSource, { availability: 'read' }> & {
      source: string;
      generatedOn: string;
    })
  | Extract<WorkSource, { availability: 'not read' }>;

export type EntityBodyOfWork = {
  /**
   * The funding groups this entity is, which hold its awards on their own page. Awards
   * and funding sources are then empty here. Empty for every other entity.
   */
  groups: Array<{ slug: string; name: string }>;
  /** Those with an award first, then most commits. */
  repositories: WorkRepository[];
  /** Awards that no repository or app here is linked to, newest first. */
  awardsWithoutWork: EntityAward[];
  /** Their figures are never added up: one transaction can use two apps. */
  apps: WorkApp[];
  /**
   * Commits in the entity's own repositories in the 52 weeks from `firstWeek`. Shared
   * repositories are left out. Null when none of its own was read.
   */
  commits: { firstWeek: string; total: number; repositories: number } | null;
  sources: {
    /** One for each source that funded the entity or could not be read, with its totals. */
    funding: FundingSource[];
    /** `readAt` is the oldest reading. Null when the entity has no code on record. */
    github: (WorkSource & { repositoriesNotRead: number }) | null;
    /** Null when the entity has no app on record. */
    leaderboard: {
      last30Days: LeaderboardSource;
      last365Days: LeaderboardSource;
    } | null;
  };
};
