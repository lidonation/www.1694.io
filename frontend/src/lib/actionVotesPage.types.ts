import type {
  ActionRead,
  GovernanceActionVotesPage,
} from '@/services/requests/governanceActions.contract';
import type { ActionVotesState } from './governanceActionParams';
import type { VoterBody } from './actionVoters';

export type ActionVotesPageProps = {
  actionId: string;
  bodies: VoterBody[];
  state: ActionVotesState;
  result: ActionRead<GovernanceActionVotesPage>;
  loading?: boolean;
  freshness?: {
    updatedAt: string | null;
    epoch: number | null;
    stale: boolean | null;
  };
  network?: 'preview' | 'mainnet';
};
