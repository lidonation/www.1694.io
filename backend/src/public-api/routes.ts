import { describeApi, readSpec } from './api.routes';
import {
  getBudgetProposal,
  listBudgetProposals,
} from './budget-proposals.routes';
import type { RouteDefinition } from './contract';
import { getEntity, listEntities } from './entities.routes';
import { getFundingGroup, listFundingGroups } from './funding-groups.routes';
import {
  getGovernanceAction,
  listGovernanceActions,
} from './governance-actions.routes';
import { getSurvey, listSurveys } from './surveys.routes';
import { listTreasuryTotals } from './treasury.routes';

/** Every route of `/v1`, in the order the reference shows them. */
export const PUBLIC_ROUTES: readonly RouteDefinition[] = [
  listGovernanceActions,
  getGovernanceAction,
  listEntities,
  getEntity,
  listFundingGroups,
  getFundingGroup,
  listBudgetProposals,
  getBudgetProposal,
  listTreasuryTotals,
  listSurveys,
  getSurvey,
  describeApi,
  readSpec,
];
