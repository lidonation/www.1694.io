import { cache } from 'react';
import { parseActionListParams } from './governanceActionParams';
import { getGovernanceActions } from '@/services/requests/governanceActions';

export const readActionList = cache((query: string) =>
  getGovernanceActions(parseActionListParams(new URLSearchParams(query)).state),
);
