import {
  getDelegationAnalytics,
  getDRepAnalytics,
  getGovernanceActionAnalytics,
  getVotingBodyAnalytics,
} from './analytics.routes';
import { describeApi, readSpec } from './api.routes';
import {
  getBudgetProposal,
  listBudgetProposals,
} from './budget-proposals.routes';
import {
  getConstitution,
  getConstitutionVersion,
  listConstitutionVersions,
} from './constitution.routes';
import type { RouteDefinition } from './contract';
import { getDRep, listDReps, listDRepVotes } from './dreps.routes';
import { getEntity, listEntities } from './entities.routes';
import { getFundingGroup, listFundingGroups } from './funding-groups.routes';
import {
  getGovernanceAction,
  listGovernanceActions,
  listGovernanceActionVotes,
} from './governance-actions.routes';
import { getSurvey, listSurveys } from './surveys.routes';
import {
  getTreasuryBeforeGovernance,
  listTreasuryTotals,
} from './treasury.routes';
import {
  compareTreasuryProjects,
  listTreasuryProjects,
} from './treasury-projects.routes';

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
  listEntities,
  getEntity,
  listFundingGroups,
  getFundingGroup,
  listBudgetProposals,
  getBudgetProposal,
  listTreasuryTotals,
  getTreasuryBeforeGovernance,
  listTreasuryProjects,
  compareTreasuryProjects,
  listSurveys,
  getSurvey,
  describeApi,
  readSpec,
];
