import { z } from 'zod';
import { getActivity, getProjectStatus } from './activity-tools';
import { getBudgetProposal, listBudgetProposals } from './budget-tools';
import { getCip1694History, getConstitution } from './constitution-tools';
import { getDRep, getDRepVotes, listDReps } from './drep-tools';
import { getEarlyTreasuryPayments } from './early-treasury-tool';
import { getEntity, listEntities } from './entity-tools';
import { getFundingGroup } from './funding-group-tool';
import {
  getActionVotes,
  getGovernanceAction,
  listGovernanceActions,
} from './governance-action-tools';
import { getNote, listNotes } from './note-tools';
import { openPage } from './open-page-tool';
import { search } from './search-tool';
import { getGovernanceStats } from './stats-tool';
import { getSurvey, listSurveys } from './survey-tools';
import type { AgentTool } from './tool';
import { getVoter } from './voter-tool';

/** The tools that only read, for the browser and the network. */
export const catalogue: readonly AgentTool[] = [
  search,
  listDReps,
  getDRep,
  getDRepVotes,
  listGovernanceActions,
  getGovernanceAction,
  getActionVotes,
  listBudgetProposals,
  getBudgetProposal,
  listEntities,
  getEntity,
  getFundingGroup,
  listSurveys,
  getSurvey,
  listNotes,
  getNote,
  getVoter,
  getConstitution,
  getCip1694History,
  getActivity,
  getGovernanceStats,
  getEarlyTreasuryPayments,
  getProjectStatus,
];

/** The tools a browser gets: `open_page` needs a tab to open pages in. */
export const browserCatalogue: readonly AgentTool[] = [...catalogue, openPage];

/** The input as callers write it, as JSON Schema. */
export const inputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.input, { io: 'input' });

/** The result, as JSON Schema. */
export const outputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.output);
