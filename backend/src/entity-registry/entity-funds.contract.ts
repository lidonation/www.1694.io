import type { ContractSnapshot } from 'src/actions-proposals/proposal-detail.contract';
import type {
  FigureSource,
  Lovelace,
} from 'src/funding-groups/cycle-summary.contract';
import type { ContractFigures } from 'src/treasury-contracts/contract-figures';

export const ENTITY_FIGURES = ['awarded', 'distributed', 'returned'] as const;
export type EntityFigureName = (typeof ENTITY_FIGURES)[number];

/** Who gave an amount, and when. The entity's own figure is never "On chain". */
export type EntityFigureSource =
  | { kind: 'on chain'; readAt: string }
  | { kind: 'reported'; reports: FigureSource[]; readAt: string }
  | { kind: 'entity'; recordedOn: string };

/** Keys the page translates; never a sentence. */
export const NOT_ATTRIBUTABLE_REASONS = [
  'return-shared-by-cycle',
  'return-shared-by-group',
  'shared-between-entities',
  'shared-project',
] as const;
export type NotAttributableReason = (typeof NOT_ATTRIBUTABLE_REASONS)[number];

/** An amount of one asset other than ada, as an exact decimal. */
export type TokenAmount = { ticker: string; amount: string };

/** What a total read from vendor projects also says. */
type ProjectTotal = {
  /** Paid in other assets, beside the ada. Nothing is converted. */
  tokens?: TokenAmount[];
  /** Projects that pay for several of the entity's own actions, each counted once. */
  countedOnce?: number;
};

/**
 * One entity total. "Not published" and "not attributable" carry no amount at all,
 * so a missing figure can never be read as 0.
 */
export type EntityFigure =
  | ({
      kind: 'amount';
      amount: Lovelace;
      source: EntityFigureSource;
      /** Actions also received by another entity, left out of this amount. */
      excludesShared?: number;
    } & ProjectTotal)
  | ({
      kind: 'zero';
      amount: '0';
      source: Extract<EntityFigureSource, { kind: 'on chain' }>;
      excludesShared?: number;
    } & ProjectTotal)
  | { kind: 'not published' }
  | { kind: 'not attributable'; reason: NotAttributableReason };

/** An entity paid only in stablecoins has milestones completed in place of an ada amount. */
export type EntityMilestones = {
  kind: 'milestones';
  completed: number;
  total: number;
  /** The oldest date these figures were read on. */
  readAt: string;
  contracts: ContractSnapshot[];
  /** Actions also received by another entity, left out of these milestones. */
  excludesShared?: number;
} & ProjectTotal;

/** A project that also pays for actions of others. It is shown whole, and is in no total. */
export type EntitySharedProject = {
  id: string;
  title: string | null;
  url: string | null;
  /** Everything the project was paid, one amount for each asset it pays in. */
  paid: TokenAmount[];
  readAt: string;
};

/** Paid so far under the entity's own USDM agreements. Never converted to ada or added to it. */
export type EntityUsdmPayments =
  | {
      kind: 'amount';
      currency: 'USDM';
      /** An exact decimal. */
      amount: string;
      source: Extract<EntityFigureSource, { kind: 'reported' }>;
      /** Agreements that also name another entity, left out of this amount. */
      excludesShared?: number;
    }
  | { kind: 'not attributable'; reason: 'shared-between-entities' };

/** Why the totals over every program leave something out. */
export const AWARDS_GAPS = ['unpublished', 'shared', 'catalyst'] as const;
export type AwardsGap = (typeof AWARDS_GAPS)[number];

/** Awards of several programs, one amount per currency. Nothing is converted. */
export type AwardedTotals = {
  /** Only what is above zero, but `paidTotals` keeps a 0 when every payment behind it is known. */
  totals: TokenAmount[];
  /** Absent when every known award is counted. */
  missing?: AwardsGap[];
};

/** Where an award comes from. A title is null when it could not be read. */
export type AwardSource =
  | { kind: 'action' | 'proposal'; id: string; title: string | null }
  /** The entity's own figure, or Project Catalyst as a whole. */
  | { kind: 'entity' | 'catalyst' };

/** One award behind `AwardedTotals`: counted with its amount, or left out with the reason. */
export type AwardItem = AwardSource &
  (
    | { amount: TokenAmount }
    /** The ticker is absent when the currency is unknown. */
    | { notCounted: AwardsGap; ticker?: string }
  );

export type EntityFunds =
  | {
      kind: 'figures';
      awarded: EntityFigure;
      /**
       * Treasury withdrawals and off-chain programs together, in each currency. Unlike
       * `awarded`, a part without a published amount is named, and the others still count.
       */
      awards?: AwardedTotals & { items?: AwardItem[] };
      distributed: EntityFigure | EntityMilestones;
      returned: EntityFigure;
      sharedProjects?: EntitySharedProject[];
      /** Treasury contracts that only this entity's actions paid, each as a whole. */
      contracts?: ContractFigures[];
      paidInUsdm?: EntityUsdmPayments;
      /** Nothing tied to the entity is in ada, so its ada totals are empty, not unpublished. */
      onlyUsdm?: true;
    }
  /** An organisation that is also a group: its figures live on the group page only. */
  | { kind: 'on group page'; groups: string[] };
