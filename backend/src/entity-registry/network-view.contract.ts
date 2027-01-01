import type {
  AwardMeaning,
  AwardSource,
  AwardSum,
} from './entity-awards.contract';
import type { AwardedTotals } from './entity-funds.contract';

/** `funder:<award source>`, `entity:<slug>` or `person:<slug>`, as the page's address names a node. */
export type NodeId = `${'funder' | 'entity' | 'person'}:${string}`;

/** Who said so, the day it was read, and where. */
export type NetworkEvidence = {
  basis: string;
  recordedOn: string;
  urls: string[];
};
export type PublicLink = { url: string; source: NetworkEvidence };

export type FunderNode = {
  id: NodeId;
  kind: 'funder';
  source: AwardSource;
  /** The entity that is this funding source. It has no node of its own. */
  entity: { slug: string; name: string } | null;
  /** Each award once, however many entities received it. Null when the source could not be read. */
  awards: number | null;
  /**
   * One sum for each currency and meaning, with each award once and in full. It can be less than
   * its lines together, because a team's award is on several. Absent like the next two when the
   * source could not be read.
   */
  totals?: Array<{ meaning: AwardMeaning } & AwardSum>;
  /** Awards without a published amount, in no total. */
  notPublished?: number;
  /** Awards without a published date. */
  undated?: number;
  /** Sources that could not be read for its entity. */
  unavailable?: AwardSource[];
};

export type EntityNode = {
  id: NodeId;
  kind: 'entity';
  slug: string;
  name: string;
  entityKind: string;
  status: string;
  /**
   * What it was awarded, one sum for each currency, as on its card. Awards it shares are left out,
   * except those of Project Catalyst, which count in full. Null when it could not be read.
   */
  awardedTotals: AwardedTotals | null;
  /** Sources that could not be read for this entity. */
  unavailable?: AwardSource[];
  /** Set when the entity is itself a person with a public role, who then has no node of their own. */
  person?: { slug: string; links: PublicLink[] };
};

export type PersonNode = {
  id: NodeId;
  kind: 'person';
  slug: string;
  name: string;
  links: PublicLink[];
};

export type NetworkNode = FunderNode | EntityNode | PersonNode;

/** The awards behind one line. Dates are whole days, and null when no award has one. */
type AwardLine = {
  source: AwardSource;
  from: NodeId;
  to: NodeId;
  awards: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Awards without a published date. */
  undated: number;
};

export type ReceivedLink = AwardLine & {
  kind: 'received';
  /** One sum for each currency and meaning, as in the entity's own list of awards. */
  totals: Array<{ meaning: AwardMeaning } & AwardSum>;
  /** Awards without a published amount, in no total. */
  notPublished: number;
  /**
   * Awards that other entities received too, absent when there are none. They are in no total,
   * unless `inTotals`: Project Catalyst does not publish how a team split its amount.
   */
  shared?: { awards: number; inTotals: boolean };
};

/** Awards the entity runs for others. It received none of the money, so there is no amount. */
export type AdministeredLink = AwardLine & { kind: 'administered' };

/** Read as a sentence: `from` is the `relation` of `to`. */
export type RelatedLink = {
  kind: 'related';
  from: NodeId;
  to: NodeId;
  relation: string;
  startedOn: string | null;
  endedOn: string | null;
  source: NetworkEvidence;
};

export type RoleLink = {
  kind: 'role';
  from: NodeId;
  to: NodeId;
  role: string;
  startedOn: string | null;
  endedOn: string | null;
  source: NetworkEvidence;
};

export type NetworkLink =
  ReceivedLink | AdministeredLink | RelatedLink | RoleLink;

export type NetworkSource = {
  source: AwardSource;
  /** `incomplete` when it could be read for some entities and not for others, which name it. */
  availability: 'read' | 'incomplete' | 'unavailable';
  /** The oldest date its awards were read on. Null when none were. */
  readAt: string | null;
};

/** Everything the network view draws. Every link joins two of the nodes. */
export type NetworkView = {
  nodes: NetworkNode[];
  links: NetworkLink[];
  /** All six, in the order of `AWARD_SOURCES`. */
  sources: NetworkSource[];
};
