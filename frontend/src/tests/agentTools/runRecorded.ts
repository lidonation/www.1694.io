import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import type {
  PublicFetcher,
  Query,
} from '../../../../packages/agent-tools/src/public-fetcher';
import { runTool } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';

export const siteUrl = 'https://www.1694.io/en';

/** Runs a tool against answers by route; a route without one is down. */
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
      const answer = answers[route] ?? new ToolError('unavailable');
      if (answer instanceof Error) throw answer;
      const parsed = response.safeParse(answer);
      if (!parsed.success) throw new ToolError('malformed_response');
      return parsed.data;
    },
  };
  const tool = catalogue.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`No tool ${name}`);
  const outcome = await runTool(tool, input, { fetcher, siteUrl });
  const result = outcome.status === 'ok' ? outcome.result : undefined;
  return { outcome, result, requests };
}
