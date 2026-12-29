import {
  getDelegationAnalytics,
  getDRepAnalytics,
  getGovernanceActionAnalytics,
  getVotingBodyAnalytics,
} from './analytics.routes';
import { describeApi, readSpec } from './api.routes';
import {
  getConstitution,
  getConstitutionVersion,
  listConstitutionVersions,
} from './constitution.routes';
import type { RouteDefinition } from './contract';
import { getDRep, listDReps, listDRepVotes } from './dreps.routes';
import {
  getGovernanceAction,
  listGovernanceActions,
  listGovernanceActionVotes,
} from './governance-actions.routes';

/** Every route of `/v1`, in the order the reference shows them. */
export const PUBLIC_ROUTES: readonly RouteDefinition[] = [
  listGovernanceActions,
  getGovernanceAction,
  listGovernanceActionVotes,
  listDReps,
  getDRep,
  listDRepVotes,
  getConstitution,
  listConstitutionVersions,
  getConstitutionVersion,
  getGovernanceActionAnalytics,
  getVotingBodyAnalytics,
  getDRepAnalytics,
  getDelegationAnalytics,
  describeApi,
  readSpec,
];
