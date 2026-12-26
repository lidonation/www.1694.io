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

const logger = new Logger('McpServer');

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

export type McpAddresses = {
  /** Where the tools read. */
  apiUrl: string;
  /** Absolute address of the site, with the page language. */
  siteUrl: string;
};

const failed = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }],
});

async function callTool(
  tool: AgentTool,
  input: unknown,
  signal: AbortSignal,
  { apiUrl, siteUrl }: McpAddresses,
): Promise<CallToolResult> {
  try {
    const outcome = await runTool(tool, input, {
      siteUrl,
      fetcher: createPublicFetcher({ apiUrl, signal }),
    });
    if (outcome.status === 'not_found')
      return failed(new ToolError('not_found').message);
    // The message already says when to try again.
    if (outcome.status === 'error') return failed(outcome.error.message);
    return {
      structuredContent: outcome.result,
      content: [{ type: 'text', text: JSON.stringify(outcome.result) }],
    };
  } catch (error) {
    signal.throwIfAborted();
    // A bug in the tool: its message is not for the caller.
    logger.error(`${tool.name} failed`, (error as Error)?.stack);
    throw new ProtocolError(
      ProtocolErrorCode.InternalError,
      'The tool failed. This does not mean that there is no data.',
    );
  }
}

/**
 * The catalogue as an MCP server, for one request. The lower-level `Server`
 * takes the schemas as they are and leaves checking the input to `runTool`, so
 * an agent reads the same here as in the browser.
 */
export function createMcpServer(addresses: McpAddresses): Server {
  const server = new Server(
    { name: '1694.io', version },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler('tools/list', () => ({ tools }));
  server.setRequestHandler('tools/call', ({ params }, { mcpReq }) => {
    const tool = catalogue.find(({ name }) => name === params.name);
    if (!tool)
      throw new ProtocolError(
        ProtocolErrorCode.InvalidParams,
        'There is no tool with this name.',
      );
    return callTool(tool, params.arguments ?? {}, mcpReq.signal, addresses);
  });
  return server;
}
