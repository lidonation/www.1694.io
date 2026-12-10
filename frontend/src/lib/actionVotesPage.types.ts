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
  /** The action read behind this page may be out of date. */
  stale?: boolean;
};
