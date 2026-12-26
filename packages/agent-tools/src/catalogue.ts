import { z } from 'zod';
import { getBudgetProposal, listBudgetProposals } from './budget-tools';
import { getDRep, getDRepVotes, listDReps } from './drep-tools';
import { search } from './search-tool';
import type { AgentTool } from './tool';
import { getVoter } from './voter-tool';

/** Every tool agents are offered, in the browser and over the network. */
export const catalogue: readonly AgentTool[] = [
  search,
  listDReps,
  getDRep,
  getDRepVotes,
  listBudgetProposals,
  getBudgetProposal,
  getVoter,
];

/** The input as callers write it, as JSON Schema. */
export const inputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.input, { io: 'input' });

/** The result, as JSON Schema. */
export const outputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.output);
