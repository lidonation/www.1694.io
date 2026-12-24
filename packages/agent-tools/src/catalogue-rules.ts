import { z } from 'zod';
import { inputJsonSchema, outputJsonSchema } from './catalogue';
import { adaAmountSchema } from './fields';
import type { AgentTool } from './tool';

const adaPattern = z.toJSONSchema(adaAmountSchema).pattern;

type Json = {
  type?: string;
  pattern?: string;
  format?: string;
  properties?: Record<string, Json>;
  additionalProperties?: unknown;
  required?: string[];
  items?: Json;
  [branch: string]: unknown;
};

const branches = (schema: Json): Json[] =>
  ['anyOf', 'oneOf', 'allOf', 'prefixItems'].flatMap(
    (key) => (schema[key] as Json[]) ?? [],
  );

/** A field's own schema, its alternatives and its list items. */
const valuesOf = (schema: Json): Json[] => [
  schema,
  ...branches(schema).flatMap(valuesOf),
  ...(schema.items ? valuesOf(schema.items) : []),
];

const describesValue = (schema: Json) =>
  ['type', 'enum', 'const', '$ref', 'anyOf', 'oneOf', 'allOf'].some(
    (key) => key in schema,
  );

/** Where an output schema would let an undeclared field or a bare amount through. */
function outputProblems(schema: Json, path: string): string[] {
  const problems: string[] = [];
  if (!describesValue(schema)) problems.push(`${path} accepts any value`);
  if (schema.type === 'object' && schema.additionalProperties !== false)
    problems.push(`${path} accepts any field`);
  for (const [name, value] of Object.entries(schema.properties ?? {})) {
    const at = `${path}.${name}`;
    const isAda = valuesOf(value).some(({ pattern }) => pattern === adaPattern);
    if (/lovelace/i.test(name)) problems.push(`${at} is in lovelace, not ada`);
    if (isAda && !name.endsWith('Ada'))
      problems.push(`${at} is an ada amount, so its name must end in "Ada"`);
    if (!isAda && name.endsWith('Ada'))
      problems.push(`${at} must be an ada decimal string`);
    problems.push(...outputProblems(value, at));
  }
  if (schema.items) problems.push(...outputProblems(schema.items, `${path}[]`));
  for (const branch of branches(schema))
    problems.push(...outputProblems(branch, path));
  for (const [name, value] of Object.entries(schema.$defs ?? {}))
    problems.push(...outputProblems(value as Json, `${path}#${name}`));
  return problems;
}

function toolProblems(tool: AgentTool): string[] {
  const problems: string[] = [];
  if (tool.name.length > 30) problems.push('name is over 30 characters');
  if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(tool.name))
    problems.push('name is not snake_case');
  if (!tool.description.trim() || tool.description.length > 500)
    problems.push('description must have 1 to 500 characters');
  try {
    inputJsonSchema(tool);
  } catch (error) {
    problems.push(`input has no JSON Schema: ${(error as Error).message}`);
  }
  try {
    const output = outputJsonSchema(tool) as Json;
    if (
      !output.required?.includes('url') ||
      output.properties?.url.format !== 'uri'
    )
      problems.push('output has no required url that is a page address');
    problems.push(...outputProblems(output, 'output'));
  } catch (error) {
    problems.push(`output has no JSON Schema: ${(error as Error).message}`);
  }
  return problems;
}

/**
 * What is wrong with a set of tools, for the tests: adapters do not load this.
 */
export function catalogueProblems(tools: readonly AgentTool[]): string[] {
  return tools.flatMap((tool, index) => {
    const problems = toolProblems(tool);
    if (tools.findIndex(({ name }) => name === tool.name) < index)
      problems.push('name is already used');
    return problems.map((problem) => `${tool.name}: ${problem}`);
  });
}
