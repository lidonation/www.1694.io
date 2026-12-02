import {
  writeActionListParams,
  type ActionListState,
} from './governanceActionParams';

export function actionListCanonical(state: ActionListState) {
  return {
    query: writeActionListParams(state).toString(),
    indexable:
      !state.q && !state.type && !state.status && state.sort === 'newest',
  };
}
