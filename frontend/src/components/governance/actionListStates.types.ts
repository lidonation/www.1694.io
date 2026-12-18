import type { ActionListState } from '@/lib/governanceActionParams';
import type {
  ActionRead,
  GovernanceActionsPage,
} from '@/services/requests/governanceActions.contract';

export type ActionListProps = {
  state: ActionListState;
  result:
    | ActionRead<GovernanceActionsPage>
    | Promise<ActionRead<GovernanceActionsPage>>;
  loading?: boolean;
  dropped?: string[];
};
