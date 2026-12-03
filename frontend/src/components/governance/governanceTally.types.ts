import type { GovernanceTally } from '../../../types/governance-tally';

export type GovernanceTallyRowsProps = {
  tally: Partial<GovernanceTally> | null | undefined;
  infoAction?: boolean;
  muted?: boolean;
  compact?: boolean;
  stacked?: boolean;
  onRetry?: () => void;
  checking?: boolean;
};
