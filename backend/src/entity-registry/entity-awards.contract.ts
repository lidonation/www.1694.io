import type { Grant } from '../actions-proposals/grant-record.contract';
import type { CatalystCompletion } from './catalyst-proposals.contract';

/** Everyone who funds an entity, in the order the page lists them. */
export const AWARD_SOURCES = [
  'cardano-treasury',
  'intersect-grants',
  'alphagrowth',
  'cardano-builder-dao',
  'amaru',
  'project-catalyst',
] as const;
export type AwardSource = (typeof AWARD_SOURCES)[number];

/** An exact decimal amount in one currency. Amounts are never converted. */
export type AwardSum = { currency: string; value: string };

/** What an amount says. Withdrawn, awarded and paid are different facts. */
export type AwardMeaning = 'withdrawn' | 'awarded' | 'paid' | 'received';

/** An unpublished amount carries no value at all, so it can never be read as 0. */
export type AwardAmount =
  | ({ availability: 'published'; meaning: AwardMeaning } & AwardSum)
  | { availability: 'not published'; meaning: AwardMeaning };

/** Keys the page translates; never a sentence. */
export type AwardStatus =
  'enacted' | 'paid' | Grant['status']['state'] | CatalystCompletion;

/** The award's own record: a page on 1694.io, or on Catalyst Explorer. */
export type AwardRecord =
  | { kind: 'governance-action'; id: string }
  | { kind: 'proposal'; id: string }
  | { kind: 'catalyst-proposal'; id: string; url: string };

export type EntityAward = {
  source: AwardSource;
  /** Unique within its source. */
  id: string;
  /** Null for a withdrawal outside any funding round. */
  round: {
    label: string;
    /** Set when the round has a page on 1694.io. */
    page: { group: string; cycle: string } | null;
  } | null;
  title: string | null;
  record: AwardRecord;
  status: AwardStatus;
  /** Enacted or last paid on. Null when the source publishes no date. */
  date: string | null;
  amount: AwardAmount;
  /** Project Catalyst only: what was awarded, when it is not what was received. */
  awarded?: AwardSum;
  /** Treasury only: what reached the entity so far. Absent when shared, and until the chain says it for this award alone. */
  reached?: AwardSum[];
  /**
   * Another entity received it too, so its amount is in no total. Null for Project Catalyst, which
   * does not say who a team's amount went to: the whole amount counts, as on the entity's page.
   */
  shared: boolean | null;
};

export type AwardSourceSummary =
  | {
      source: AwardSource;
      availability: 'read';
      /** The oldest date its figures were read on. */
      readAt: string;
      awards: number;
      /** One sum for each currency and meaning; empty when nothing is published. */
      totals: Array<{ meaning: AwardMeaning } & AwardSum>;
      /** Awards without a published amount, in no total. */
      notPublished: number;
      /** Awards another entity received too, in no total. */
      shared: number;
    }
  /** It could not be read. The awards of the others are complete. */
  | { source: AwardSource; availability: 'unavailable' };

export type EntityAwards =
  | {
      kind: 'awards';
      /** Newest first; awards without a date come last. */
      awards: EntityAward[];
      /** Only sources that funded the entity or could not be read. Nothing is added across sources. */
      sources: AwardSourceSummary[];
    }
  /** An organisation that is also a funding group: its record is on the group page. */
  | { kind: 'on group page'; groups: string[] };

/** An entity's list of awards in short, for a directory row. */
export type AwardsSummary = {
  /** Who funded it, in the order of `AWARD_SOURCES`. */
  sources: AwardSource[];
  count: number;
  /** Null when no award has a published date. */
  lastAwardDate: string | null;
  /** Sources that could not be read. The other figures leave them out. */
  unavailable: AwardSource[];
};
