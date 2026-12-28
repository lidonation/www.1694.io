import type { contractProgress } from 'src/actions-proposals/proposal-detail.contract';
import type {
  FigureSource,
  Lovelace,
} from 'src/funding-groups/cycle-summary.contract';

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
  'mixed-currencies',
  'shared-between-entities',
] as const;
export type NotAttributableReason = (typeof NOT_ATTRIBUTABLE_REASONS)[number];

/**
 * One entity total. "Not published" and "not attributable" carry no amount at all,
 * so a missing figure can never be read as 0.
 */
export type EntityFigure =
  | {
      kind: 'amount';
      amount: Lovelace;
      source: EntityFigureSource;
      /** Actions also received by another entity, left out of this amount. */
      excludesShared?: number;
    }
  | {
      kind: 'zero';
      amount: '0';
      source: Extract<EntityFigureSource, { kind: 'on chain' }>;
      excludesShared?: number;
    }
  | { kind: 'not published' }
  | { kind: 'not attributable'; reason: NotAttributableReason };

type MilestoneProgress = Extract<
  ReturnType<typeof contractProgress>,
  { mode: 'milestones' }
>;

/** A stablecoin contract reports milestones completed in place of Distributed. */
export type EntityMilestones = {
  kind: 'milestones';
  completed: number;
  total: number;
  contracts: MilestoneProgress['contracts'];
  /** Actions also received by another entity, left out of these milestones. */
  excludesShared?: number;
};

export type EntityFunds =
  | {
      kind: 'figures';
      awarded: EntityFigure;
      distributed: EntityFigure | EntityMilestones;
      returned: EntityFigure;
    }
  /** An organisation that is also a group: its figures live on the group page only. */
  | { kind: 'on group page'; groups: string[] };
