import { browserCatalogue } from '../../../../packages/agent-tools/src/catalogue';
import type {
  PublicFetcher,
  Query,
} from '../../../../packages/agent-tools/src/public-fetcher';
import { runTool } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';

export const siteUrl = 'https://www.1694.io/en';

export function getTool(name: string) {
  const tool = browserCatalogue.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`No tool ${name}`);
  return tool;
}

/**
 * Runs a tool of the catalogue against answers by route. An answer can be a
 * function of the query; a route without an answer is down.
 */
export async function run(
  name: string,
  input: unknown,
  answers: Record<string, unknown> = {},
) {
  const requests: { path: string; query?: Query }[] = [];
  const fetcher: PublicFetcher = {
    async get(path, response, query) {
      const route = path.join('/');
      requests.push({ path: route, query });
      const found = answers[route] ?? new ToolError('unavailable');
      const answer = typeof found === 'function' ? found(query) : found;
      if (answer instanceof Error) throw answer;
      // As the real fetcher reports it.
      const parsed = response.safeParse(answer);
      if (!parsed.success) throw new ToolError('malformed_response');
      return parsed.data;
    },
  };
  const outcome = await runTool(getTool(name), input, { fetcher, siteUrl });
  const result = outcome.status === 'ok' ? outcome.result : undefined;
  return { outcome, result, requests };
}
