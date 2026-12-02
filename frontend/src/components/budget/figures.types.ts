export type NumericFigure =
  | { kind: 'ada'; lovelace: string }
  | { kind: 'count'; value: number }
  | { kind: 'percent'; value: number };

export type MissingFigure =
  { kind: 'not-published' } | { kind: 'not-imported' };

export type BudgetFigureValue =
  NumericFigure | MissingFigure | { kind: 'quote'; text: string };

export type FigureSource = {
  id: string;
  label: string;
  readAt: string;
  value: BudgetFigureValue;
};

export type FigureBySourceProps = {
  metric: string;
  groupName: string;
  chain?: Omit<FigureSource, 'label'>;
  groupReports: boolean;
  reports?: readonly FigureSource[];
  arrangement?: 'below' | 'beside';
  showAgreement?: boolean;
};

export type FigureStubProps = {
  metric: string;
  state: MissingFigure['kind'];
  sourceName?: string;
};
