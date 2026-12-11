import { getGovernanceActionVotes } from '@/services/requests/governanceActions';
import type { GovernanceActionFrameRecord } from '@/services/requests/governanceActions.contract';
import { actionVoterBodies } from './actionVoters';
import {
  parseActionVotesParams,
  type ActionSearchParams,
} from './governanceActionParams';

export async function loadActionVotesPage(
  record: GovernanceActionFrameRecord,
  params: ActionSearchParams,
) {
  const bodies = actionVoterBodies(record.votes);
  const defaultBody = bodies[0] ?? 'dreps';
  const { state, dropped } = parseActionVotesParams(params, defaultBody);
  if (!bodies.includes(state.body)) {
    state.body = defaultBody;
    state.page = 1;
    dropped.push('body');
  }
  let result = await getGovernanceActionVotes(record.id, state);
  if (
    result.kind === 'ok' &&
    state.page > Math.max(1, result.data.meta.totalPages)
  ) {
    state.page = Math.max(1, result.data.meta.totalPages);
    result = await getGovernanceActionVotes(record.id, state);
  }
  return { state, bodies, result, dropped };
}
