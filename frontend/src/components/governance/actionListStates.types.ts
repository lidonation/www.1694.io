import type { ActionListState } from '@/lib/governanceActionParams';
import type {
  ActionRead,
  GovernanceActionsPage,
} from '@/services/requests/governanceActions.contract';

export type ActionListProps = {
  state: ActionListState;
  result: ActionRead<GovernanceActionsPage>;
  network?: 'mainnet' | 'preview';
  loading?: boolean;
  dropped?: string[];
};
