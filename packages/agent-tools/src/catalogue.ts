import { z } from 'zod';
import type { AgentTool } from './tool';

/** Every tool agents are offered, in the browser and over the network. */
export const catalogue: readonly AgentTool[] = [];

/** The input as callers write it, as JSON Schema. */
export const inputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.input, { io: 'input' });

/** The result, as JSON Schema. */
export const outputJsonSchema = (tool: AgentTool) =>
  z.toJSONSchema(tool.output);
