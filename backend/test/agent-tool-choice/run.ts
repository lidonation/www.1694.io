/**
 * Asks an agent the questions, with every tool of the catalogue on offer, and
 * writes down which tools it used. It costs model usage, so nothing starts it
 * by itself. See README.md.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createMcpHandler, Server } from '@modelcontextprotocol/server';
import {
  browserCatalogue,
  inputJsonSchema,
  outputJsonSchema,
} from '../../src/mcp/agent-tools/catalogue';
import { createPublicFetcher } from '../../src/mcp/agent-tools/public-fetcher';
import { runTool } from '../../src/mcp/agent-tools/tool';
import { ToolError } from '../../src/mcp/agent-tools/tool-error';
import { type Call, grade, type Question } from './grade';
import { questions } from './questions';

const { values: options } = parseArgs({
  options: {
    model: { type: 'string', default: 'sonnet' },
    api: { type: 'string', default: 'https://api.1694.io' },
    site: { type: 'string', default: 'https://www.1694.io/en' },
    only: { type: 'string' },
    parallel: { type: 'string', default: '3' },
    out: { type: 'string' },
    check: { type: 'boolean', default: false },
  },
});

const SESSION_TIMEOUT_MS = 180_000;
const SERVER = '1694';

/** Says nothing about the tools, so that their descriptions do the work. */
const SYSTEM_PROMPT = `You help a person who is reading 1694.io, a website about Cardano governance. Answer their question from what your tools return, in at most five sentences. End with a line that says "Found: yes" if the tools gave you the answer or did what the person asked, or "Found: no" if they did not.`;

const run = (name: string, input: unknown) => {
  const tool = browserCatalogue.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`No tool ${name}`);
  return runTool(tool, input, {
    siteUrl: options.site,
    fetcher: createPublicFetcher({ apiUrl: options.api }),
  });
};

type Session = { calls: Call[]; onList: () => void };

/** The catalogue as a browser gets it, with `open_page`, over MCP. */
function createToolServer({ calls, onList }: Session): Server {
  const server = new Server(
    { name: '1694.io', version: '0.0.0' },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler('tools/list', () => {
    onList();
    return {
      tools: browserCatalogue.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: inputJsonSchema(tool) as { type: 'object' },
        outputSchema: outputJsonSchema(tool),
        annotations: {
          readOnlyHint: tool.annotations.readOnly,
          openWorldHint: tool.annotations.untrustedContent,
        },
      })),
    };
  });
  server.setRequestHandler('tools/call', async ({ params }) => {
    const call: Call = {
      tool: params.name,
      input: params.arguments ?? {},
      outcome: 'failed',
    };
    calls.push(call);
    const outcome = await run(params.name, call.input);
    if (outcome.status !== 'ok') {
      const text =
        outcome.status === 'error'
          ? outcome.error.message
          : new ToolError('not_found').message;
      return { isError: true, content: [{ type: 'text', text }] };
    }
    call.outcome = 'ok';
    return {
      structuredContent: outcome.result,
      content: [{ type: 'text', text: JSON.stringify(outcome.result) }],
    };
  });
  return server;
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

/** Serves the tools on this computer only, and notes the calls. */
async function offerTools(session: Session) {
  const handler = createMcpHandler(() => createToolServer(session));
  const server = createServer((request, response) => {
    void (async () => {
      const answer = await handler.fetch(
        new Request('http://127.0.0.1/mcp', {
          method: request.method,
          headers: Object.entries(request.headers).flatMap(
            ([name, value]): [string, string][] =>
              typeof value === 'string' ? [[name, value]] : [],
          ),
          body: request.method === 'POST' ? await bodyOf(request) : undefined,
        }),
      );
      response.writeHead(answer.status, Object.fromEntries(answer.headers));
      response.end(Buffer.from(await answer.arrayBuffer()));
    })().catch(() => response.writeHead(500).end());
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/mcp`, close: () => server.close() };
}

type Reply = { answer: string; model: string; costUsd: number };

/** One session of Claude Code with these tools and nothing else. */
async function askClaude(ask: string, url: string): Promise<Reply> {
  const folder = mkdtempSync(join(tmpdir(), 'agent-tool-choice-'));
  const servers = { mcpServers: { [SERVER]: { type: 'http', url } } };
  try {
    const written = await new Promise<string>((done, fail) => {
      const agent = spawn(
        'claude',
        [
          ...['-p', ask, '--model', options.model],
          ...['--system-prompt', SYSTEM_PROMPT, '--setting-sources', ''],
          ...['--mcp-config', JSON.stringify(servers), '--strict-mcp-config'],
          ...['--tools', '', '--allowedTools', `mcp__${SERVER}`],
          ...['--output-format', 'json', '--no-session-persistence'],
          ...['--max-budget-usd', '1'],
        ],
        {
          cwd: folder,
          // The whole list at once, as a browser gives it.
          env: { ...process.env, ENABLE_TOOL_SEARCH: 'false' },
          stdio: ['ignore', 'pipe', 'inherit'],
          timeout: SESSION_TIMEOUT_MS,
        },
      );
      let output = '';
      agent.stdout.on('data', (chunk) => (output += chunk));
      agent.on('error', fail);
      agent.on('close', (code) =>
        code === 0 ? done(output) : fail(new Error(`claude ended: ${code}`)),
      );
    });
    const parsed = JSON.parse(written);
    const result = Array.isArray(parsed) ? parsed.at(-1) : parsed;
    if (result.is_error) throw new Error(`claude: ${result.subtype}`);
    return {
      answer: result.result,
      model: Object.keys(result.modelUsage ?? {}).join(', ') || options.model,
      costUsd: result.total_cost_usd,
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

type Row = {
  id: string;
  status: 'passed' | 'failed' | 'not measured';
  problems: string[];
  strayTools: string[];
  calls: Call[];
} & Partial<Reply>;

async function measure(question: Question): Promise<Row> {
  const calls: Call[] = [];
  const row = { id: question.id, strayTools: [], calls };
  const notMeasured = (problem: string): Row => ({
    ...row,
    status: 'not measured',
    problems: [problem],
  });
  let read = {};
  if (question.read) {
    const outcome = await run(...question.read);
    if (outcome.status !== 'ok')
      return notMeasured(`${question.read[0]} could not read the known answer`);
    read = outcome.result;
  }
  if (options.check) {
    const { facts } = question;
    const known = typeof facts === 'function' ? facts(read) : facts;
    return { ...row, status: 'passed', problems: known.map(factText) };
  }
  let listed = false;
  const tools = await offerTools({ calls, onList: () => (listed = true) });
  try {
    const reply = await askClaude(question.ask, tools.url);
    if (!listed) return notMeasured('the agent never asked for the tools');
    const { passed, ...found } = grade(question, calls, reply.answer, read);
    return { ...row, ...reply, ...found, status: passed ? 'passed' : 'failed' };
  } catch (error) {
    return notMeasured(String(error));
  } finally {
    tools.close();
  }
}

const factText = (fact: unknown) =>
  fact instanceof RegExp ? String(fact) : JSON.stringify(fact);

async function main() {
  const wanted = options.only?.split(',');
  const waiting = questions.filter(({ id }) => !wanted || wanted.includes(id));
  const order = waiting.map(({ id }) => id);
  const rows: Row[] = [];
  await Promise.all(
    Array.from({ length: Number(options.parallel) }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const row = await measure(next);
        rows.push(row);
        const used = row.calls.map(({ tool }) => tool).join(' > ') || '-';
        console.log(
          [row.status, row.id, used, row.problems.join('; ')].join(' | '),
        );
      }
    }),
  );
  rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const total = (status: Row['status']) =>
    rows.filter((row) => row.status === status).length;
  const cost = rows.reduce((sum, { costUsd = 0 }) => sum + costUsd, 0);
  console.log(
    `${total('passed')} passed, ${total('failed')} failed, ${total('not measured')} not measured, $${cost.toFixed(2)}`,
  );
  if (options.out)
    writeFileSync(options.out, `${JSON.stringify(rows, null, 2)}\n`);
}

void main();
