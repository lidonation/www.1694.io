import { Logger } from '@nestjs/common';
import {
  type CallToolResult,
  ProtocolError,
  ProtocolErrorCode,
  Server,
  type Tool,
} from '@modelcontextprotocol/server';
import { version } from '../../package.json';
import {
  catalogue,
  inputJsonSchema,
  outputJsonSchema,
} from './agent-tools/catalogue';
import { createPublicFetcher } from './agent-tools/public-fetcher';
import { type AgentTool, runTool } from './agent-tools/tool';
import { ToolError } from './agent-tools/tool-error';
import type { McpCall } from '../upkeep/shared/mcp/mcp-usage';

const logger = new Logger('McpServer');

/** A tool may read several routes in turn; each read has its own, shorter limit. */
export const MCP_CALL_TIMEOUT_MS = 20_000;

const tools = catalogue.map((tool): Tool => ({
  name: tool.name,
  description: tool.description,
  inputSchema: inputJsonSchema(tool) as Tool['inputSchema'],
  outputSchema: outputJsonSchema(tool),
  annotations: {
    readOnlyHint: tool.annotations.readOnly,
    // The nearest MCP has to "can hold text written by anyone".
    openWorldHint: tool.annotations.untrustedContent,
  },
}));

export type McpServerOptions = {
  /** Where the tools read. */
  apiUrl: string;
  /** Absolute address of the site, with the page language. */
  siteUrl: string;
  /** Told about every call once it has ended. */
  onCall: (call: McpCall) => void;
};

const failed = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }],
});

function placeOf(error: unknown): string {
  if (!(error instanceof Error)) return 'not an error';
  const frames =
    error.stack?.replace(error.message, '').match(/^ {4}at .*$/gm) ?? [];
  return [error.constructor.name, ...frames].join('\n');
}

async function callTool(
  tool: AgentTool,
  input: unknown,
  signal: AbortSignal,
  { apiUrl, siteUrl, onCall }: McpServerOptions,
): Promise<CallToolResult> {
  const started = performance.now();
  const timeout = AbortSignal.timeout(MCP_CALL_TIMEOUT_MS);
  let ended = 'failed';
  try {
    const outcome = await runTool(tool, input, {
      siteUrl,
      fetcher: createPublicFetcher({
        apiUrl,
        signal: AbortSignal.any([signal, timeout]),
      }),
    });
    ended = outcome.status === 'error' ? outcome.error.code : outcome.status;
    if (outcome.status === 'not_found')
      return failed(new ToolError('not_found').message);
    // The message already says when to try again.
    if (outcome.status === 'error') return failed(outcome.error.message);
    return {
      structuredContent: outcome.result,
      content: [{ type: 'text', text: JSON.stringify(outcome.result) }],
    };
  } catch (error) {
    if (signal.aborted) {
      ended = 'cancelled';
      throw error;
    }
    if (timeout.aborted) {
      ended = 'timeout';
      return failed(new ToolError('timeout').message);
    }
    // A bug in the tool. Its message is not for the caller, and it can quote
    // the input, so the log only gets the type and the place.
    logger.error(`${tool.name} failed: ${placeOf(error)}`);
    throw new ProtocolError(
      ProtocolErrorCode.InternalError,
      'The tool failed. This does not mean that there is no data.',
    );
  } finally {
    onCall({
      tool: tool.name,
      outcome: ended,
      milliseconds: performance.now() - started,
    });
  }
}

/**
 * The catalogue as an MCP server, for one request. The lower-level `Server`
 * takes the schemas as they are and leaves checking the input to `runTool`, so
 * an agent reads the same here as in the browser.
 */
export function createMcpServer(options: McpServerOptions): Server {
  const server = new Server(
    { name: '1694.io', version },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler('tools/list', () => ({ tools }));
  server.setRequestHandler('tools/call', ({ params }, { mcpReq }) => {
    const tool = catalogue.find(({ name }) => name === params.name);
    if (!tool) {
      // Not the name that was sent, which can be anything.
      options.onCall({
        tool: 'unknown',
        outcome: 'invalid_input',
        milliseconds: 0,
      });
      throw new ProtocolError(
        ProtocolErrorCode.InvalidParams,
        'There is no tool with this name.',
      );
    }
    return callTool(tool, params.arguments ?? {}, mcpReq.signal, options);
  });
  return server;
}
