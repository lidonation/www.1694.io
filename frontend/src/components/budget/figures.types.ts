import type { EntityReference } from '@/components/entities/entity.types';

export type NumericFigure =
  | { kind: 'ada'; lovelace: string }
  | { kind: 'count'; value: number }
  | { kind: 'percent'; value: number };

export type MissingFigure =
  { kind: 'not-published' } | { kind: 'not-imported' };

/** An amount in an asset other than ada, as an exact decimal. It is never compared with ada. */
export type TokenFigure = { kind: 'token'; ticker: string; amount: string };

export type BudgetFigureValue =
  NumericFigure | MissingFigure | TokenFigure | { kind: 'quote'; text: string };

export type FigureSource = {
  id: string;
  label: string;
  readAt: string;
  value: BudgetFigureValue;
  /** The entity's own figure reads "Figure from …", never "read". */
  from?: 'entity';
};

export type FigureBySourceProps = {
  metric: string;
  groupName: string;
  chain?: Omit<FigureSource, 'label'>;
  /** Name the primary figure's source in place of "On chain": a reporter, or the entity. */
  chainLabel?: string;
  groupReports: boolean;
  reports?: readonly FigureSource[];
  arrangement?: 'below' | 'beside';
  showAgreement?: boolean;
  /** Say "The chain shows none." under an on-chain zero, with its source shown. */
  explainZero?: boolean;
  /** Show the primary figure's source line; by default it shows only beside reports. */
  showSource?: boolean;
};

export type StubEntity = Pick<EntityReference, 'slug' | 'name' | 'status'>;

export type FigureStubProps = {
  metric: string;
  sourceName?: string;
} & (
  | {
      state: MissingFigure['kind'] | 'not-awarded' | 'not-applicable';
      /** The entity the figure belongs to: its name and call to action replace the generic ones. */
      entity?: StubEntity;
      destination?: 'profile';
      /** A card has no room for the sentence or the call to action. */
      badgeOnly?: boolean;
    }
  | { state: 'not-attributable'; reason: string }
);
