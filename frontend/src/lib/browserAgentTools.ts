import { z } from 'zod';
import type { ShowPage, ShowPageOutcome } from '@/hooks/useShowPage';
import { publicApi } from '@/lib/publicApi';
import type { DraftTool, ToolHost, TrialTool, WebMcp } from '@/lib/webMcp';
import {
  browserCatalogue,
  inputJsonSchema,
  outputJsonSchema,
} from '../../../packages/agent-tools/src/catalogue';
import { openPage } from '../../../packages/agent-tools/src/open-page-tool';
import {
  runTool,
  type AgentTool,
} from '../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../packages/agent-tools/src/tool-error';

type Site = { locale: string; showPage: ShowPage };

const notOpened: Record<Exclude<ShowPageOutcome, 'opened'>, string> = {
  unsaved:
    'The page was not opened, because the person has unsaved changes. 1694.io is asking them whether to leave.',
  elsewhere: 'The page was not opened, because the person went to another one.',
  timeout: 'The page did not open in time. It may still open.',
};

const failureSchema = z.strictObject({
  error: z.string().describe('Why there is no result.'),
});

/** Runs one call; throws a `ToolError` when it has no result. */
async function call(
  tool: AgentTool,
  input: unknown,
  { locale, showPage }: Site,
  signal?: AbortSignal,
) {
  const outcome = await runTool(tool, input, {
    siteUrl: `${window.location.origin}/${locale}`,
    fetcher: publicApi(signal),
  });
  if (outcome.status === 'ok') {
    if (tool === openPage) {
      const shown = await showPage(String(outcome.result.url), signal);
      if (shown !== 'opened')
        throw new ToolError('not_opened', undefined, notOpened[shown]);
    }
    return outcome.result;
  }
  if (outcome.status === 'not_found') throw new ToolError('not_found');
  // The message already says when to try again.
  throw new ToolError(outcome.error.code, undefined, outcome.error.message);
}

const draftTool = (tool: AgentTool, site: Site): DraftTool => ({
  name: tool.name,
  naturalLanguageProperties: {
    description: tool.description,
    inputSchema: inputJsonSchema(tool),
    outputSchema: outputJsonSchema(tool),
    annotations: {
      effectHint: tool.annotations.readOnly ? 'none' : 'modifies',
      outputTrustHint: tool.annotations.untrustedContent
        ? 'untrusted'
        : 'unknown',
    },
  },
  execute: (input, options) => call(tool, input, site, options?.signal),
});

/**
 * Chrome tells the agent only that a rejected call failed, not why, so here a
 * failure is a result, which the output schema declares.
 */
const trialTool = (tool: AgentTool, site: Site): TrialTool => ({
  name: tool.name,
  description: tool.description,
  inputSchema: inputJsonSchema(tool),
  outputSchema: {
    type: 'object',
    ...z.toJSONSchema(z.union([tool.output, failureSchema])),
  },
  annotations: {
    readOnlyHint: tool.annotations.readOnly,
    untrustedContentHint: tool.annotations.untrustedContent,
  },
  execute: async (input, options) => {
    try {
      return await call(tool, input, site, options?.signal);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      return { error: error.message };
    }
  },
});

/**
 * Offers the whole catalogue to the browser's agent until `registration` is
 * aborted. When one tool is refused, it aborts `registration` and rejects.
 */
export async function registerAgentTools(
  webMcp: WebMcp,
  site: Site,
  registration: AbortController,
): Promise<void> {
  const { signal } = registration;
  if (signal.aborted) return;
  // Every definition is built before the first is registered.
  const register = <Tool>(
    host: ToolHost<Tool>,
    define: (tool: AgentTool, site: Site) => Tool,
  ) =>
    browserCatalogue
      .map((tool) => define(tool, site))
      .map(async (tool) => host.registerTool(tool, { signal }));
  try {
    await Promise.all(
      webMcp.version === 'draft'
        ? register(webMcp.host, draftTool)
        : register(webMcp.host, trialTool),
    );
  } catch (error) {
    // Removed before it finished, for example by a language change.
    if (signal.aborted) return;
    registration.abort();
    throw error;
  }
}
