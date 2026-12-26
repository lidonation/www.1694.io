import { z } from 'zod';
import { getActivity, getProjectStatus } from './activity-tools';
import { getBudgetProposal, listBudgetProposals } from './budget-tools';
import { getCip1694History, getConstitution } from './constitution-tools';
import { getDRep, getDRepVotes, listDReps } from './drep-tools';
import { getEntity, listEntities } from './entity-tools';
import { getFundingGroup } from './funding-group-tool';
import {
  getActionVotes,
  getGovernanceAction,
  listGovernanceActions,
} from './governance-action-tools';
import { getNote, listNotes } from './note-tools';
import { search } from './search-tool';
import { getGovernanceStats } from './stats-tool';
import { getSurvey, listSurveys } from './survey-tools';
import type { AgentTool } from './tool';
import { getVoter } from './voter-tool';

/** Every tool agents are offered, in the browser and over the network. */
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
  getProjectStatus,
];

/** The input as callers write it, as JSON Schema. */
export const inputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.input, { io: 'input' });

/** The result, as JSON Schema. */
export const outputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.output);
