import {
  Controller,
  Get,
  Global,
  type INestApplication,
  Logger,
  Module,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { configureSessionSecurity } from '../auth/session-cookie';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { RuntimeSettingGuard } from '../runtime-config/runtime-setting.guard';
import {
  catalogue,
  inputJsonSchema,
  outputJsonSchema,
} from './agent-tools/catalogue';
import { MCP_CALL_TIMEOUT_MS } from './agent-tools/mcp-limits';
import { ToolError } from './agent-tools/tool-error';
import { MCP_REDIS } from './mcp-limiter';
import { McpModule } from './mcp.module';

const site = 'https://preview.1694.io';
const session = {
  Cookie: '__Host-session1694=token',
  Authorization: 'Bearer token',
};
const author = { voterId: 'drep1author', displayName: 'Ada' };
const list = {
  total: 1,
  pageSize: 10,
  notes: [
    {
      id: 7,
      title: 'Why I voted yes',
      sharing: 'everyone',
      publishedAt: '2026-12-01T10:00:00.000Z',
      editedAt: null,
      responseCount: 0,
      author,
      internalScore: 5,
    },
  ],
};
/** The answer to a read of the public API, which the tools make over HTTP. */
const answer = vi.fn<(req: Request) => unknown>();

@Controller()
class OtherRoutes {
  @Get('notes/all')
  notes(@Req() req: Request) {
    return answer(req);
  }

  @Get('notes/:id/single')
  note(@Param('id') _id: string, @Req() req: Request) {
    return answer(req);
  }

  @Post('mcp-other')
  write() {
    return { written: true };
  }
}

/** What the limit and the counts need; `mcp-limits.spec.ts` uses a real Redis. */
const redis = {
  eval: vi.fn(),
  counted: vi.fn<(key: string, field: string | number) => void>(),
  exec: vi.fn(),
  disconnect: vi.fn(),
  multi() {
    const change = (key: string, field: string | number) => {
      redis.counted(key, field);
      return batch;
    };
    const batch = { hincrby: change, expire: change, exec: redis.exec };
    return batch;
  },
};
const enabled = vi.fn<(id: string) => boolean>();

@Global()
@Module({
  providers: [
    RuntimeSettingGuard,
    { provide: RuntimeConfigService, useValue: { isEnabled: enabled } },
  ],
  exports: [RuntimeSettingGuard, RuntimeConfigService],
})
class SettingsModule {}

let app: INestApplication;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [() => ({ CARDANO_NETWORK: 'preview', JWT_SECRET: 'secret' })],
      }),
      SettingsModule,
      McpModule,
    ],
    controllers: [OtherRoutes],
  })
    .overrideProvider(MCP_REDIS)
    .useValue(redis)
    .compile();
  app = module.createNestApplication({ bodyParser: false, logger: false });
  configureSessionSecurity(app, site);
  configureInteractionBodies(app);
  await app.listen(0);
});
afterAll(() => app.close());
beforeEach(() => {
  answer.mockReset().mockReturnValue(list);
  enabled.mockReset().mockReturnValue(true);
  redis.eval.mockReset().mockResolvedValue([1, 10_000]);
  redis.exec.mockReset().mockResolvedValue([]);
  redis.counted.mockReset();
});

const VERSION = '2026-07-28';

/** One request as the current protocol wants it. */
function send(
  method: string,
  params: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) {
  const name = params.name as string | undefined;
  return request(app.getHttpServer())
    .post('/mcp')
    .set({
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': VERSION,
      'Mcp-Method': method,
      ...(name && { 'Mcp-Name': name }),
      ...headers,
    })
    .send({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': VERSION,
          'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    });
}

const call = (
  name: string,
  input: Record<string, unknown> = {},
  headers?: Record<string, string>,
) => send('tools/call', { name, arguments: input }, headers);

/** One request as clients before 2026-07-28 send it. */
const sendOld = (version: string, message: object) =>
  request(app.getHttpServer())
    .post('/mcp')
    .set({
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': version,
    })
    .send(message);
const oldAnswer = (response: { text: string }) =>
  JSON.parse(/^data: (\{.*)$/m.exec(response.text)[1]);

it('offers the tools of the browser with the same wording and schemas', async () => {
  const { body } = await send('tools/list').expect(200);
  expect(body.result.tools).toEqual(
    catalogue.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: inputJsonSchema(tool),
      outputSchema: outputJsonSchema(tool),
      annotations: {
        readOnlyHint: true,
        openWorldHint: tool.annotations.untrustedContent,
      },
    })),
  );
  const names = body.result.tools.map(({ name }) => name);
  expect(names).toContain('search');
  expect(names).not.toContain('open_page');
});

it('answers a call from data the API gives the public', async () => {
  const { body } = await call('list_notes').expect(200);
  const result = {
    url: `${site}/en/dreps/notes`,
    total: 1,
    page: 1,
    pages: 1,
    notes: [
      {
        id: 7,
        title: 'Why I voted yes',
        author: { id: 'drep1author', name: 'Ada', verified: true },
        publishedOn: '2026-12-01',
        responses: 0,
      },
    ],
  };
  expect(body.result.structuredContent).toEqual(result);
  expect(body.result.content).toEqual([
    { type: 'text', text: JSON.stringify(result) },
  ]);
  expect(body.result.isError).not.toBe(true);
});

it('reads the same with a session cookie or an authorization header', async () => {
  const signedOut = await call('list_notes').expect(200);
  const signedIn = await call('list_notes', {}, { ...session, Origin: site });
  expect(signedIn.body).toEqual(signedOut.body);
  expect(answer).toHaveBeenCalledTimes(2);
  for (const [{ headers }] of answer.mock.calls) {
    expect(headers).not.toHaveProperty('cookie');
    expect(headers).not.toHaveProperty('authorization');
  }
});

it('needs no Origin, and refuses one that is not allowed', async () => {
  await send('tools/list').expect(200);
  await send('tools/list', {}, { Origin: site }).expect(200);
  // Some clients are set up with a slash at the end; it is the same route.
  await request(app.getHttpServer())
    .post('/mcp/')
    .set('Accept', 'application/json, text/event-stream')
    .type('json')
    .send('{')
    .expect(400);
  for (const Origin of ['https://evil.example', 'null', ''])
    await send('tools/list', {}, { Origin }).expect(403);
  await request(app.getHttpServer())
    .delete('/mcp')
    .set('Origin', 'https://evil.example')
    .expect(403);
});

it('still refuses every other write without an Origin', async () => {
  for (const path of ['/mcp-other', '/mcp/other', '/elsewhere/mcp'])
    await request(app.getHttpServer()).post(path).send({}).expect(403);
  await request(app.getHttpServer())
    .post('/mcp-other')
    .set('Origin', site)
    .expect(201);
});

it.each(['get', 'delete', 'put', 'patch'] as const)(
  'answers 405 to %s, with or without a session',
  async (method) => {
    const server = app.getHttpServer();
    const response = await request(server)[method]('/mcp').expect(405);
    expect(response.headers.allow).toBe('POST');
    await request(server)
      [method]('/mcp')
      .set({ ...session, 'Mcp-Session-Id': 'x' })
      .expect(405);
  },
);

it.each([
  ['the input is not valid', { id: 'seven' }, undefined, /^id: /],
  ['a field is unknown', { id: 7, draft: true }, undefined, /draft/],
  ['there is no such note', { id: 7 }, 404, new ToolError('not_found').message],
  ['the API is down', { id: 7 }, 503, new ToolError('unavailable', 30).message],
])('says so when %s', async (_case, input, status, message) => {
  answer.mockImplementation(({ res }) => {
    res.status(status).set('Retry-After', '30');
    return {};
  });
  const { body } = await call('get_note', input).expect(200);
  expect(body.result.isError).toBe(true);
  expect(body.result).not.toHaveProperty('structuredContent');
  if (message instanceof RegExp)
    expect(body.result.content[0].text).toMatch(message);
  else expect(body.result.content[0].text).toBe(message);
});

it('does not tell the caller what broke inside a tool', async () => {
  const tool = catalogue.find(({ name }) => name === 'list_notes');
  const broken = vi.spyOn(tool, 'project').mockImplementation(() => {
    throw new TypeError('internal detail');
  });
  const { text } = await call('list_notes');
  broken.mockRestore();
  expect(text).toContain('The tool failed.');
  expect(text).not.toContain('internal detail');
});

it('refuses a tool that does not exist', async () => {
  const { body } = await call('open_page');
  expect(body.error.message).toBe('There is no tool with this name.');
});

it.each(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'])(
  'answers a client that speaks %s, without a session',
  async (version) => {
    const greeting = await sendOld(version, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: version,
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      },
    }).expect(200);
    expect(oldAnswer(greeting).result.protocolVersion).toBe(version);
    expect(greeting.headers).not.toHaveProperty('mcp-session-id');
    await sendOld(version, {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    }).expect(202);
    const listed = await sendOld(version, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    }).expect(200);
    expect(oldAnswer(listed).result.tools).toHaveLength(catalogue.length);
    const called = await sendOld(version, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'list_notes', arguments: {} },
    }).expect(200);
    expect(oldAnswer(called).result.structuredContent.total).toBe(1);
  },
);

it('takes one message per request', async () => {
  const one = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  const { body } = await sendOld('2025-03-26', [one, one]).expect(400);
  expect(body.error.code).toBe(-32600);
});

it('keeps no connection open to wait for changes', async () => {
  const { body } = await send('subscriptions/listen', {
    notifications: { toolsListChanged: true },
  });
  expect(body.error).toBeDefined();
});

it('answers a body it cannot read in the form of the protocol', async () => {
  const post = (type: string, body: string) =>
    request(app.getHttpServer())
      .post('/mcp')
      .set({ Accept: 'application/json, text/event-stream' })
      .type(type)
      .send(body);
  const broken = await post('application/json', '{').expect(400);
  expect(broken.body.error.code).toBe(-32700);
  await post('text/plain', '{}').expect(415);
  await post('application/json', `"${'x'.repeat(101 * 1024)}"`).expect(413);
});

it('stops reading when the caller goes away', async () => {
  const stopped = new Promise<void>((resolve) => {
    answer.mockImplementation(({ res }) => {
      res.on('close', resolve);
      pending.abort();
      return new Promise(() => {});
    });
  });
  const pending = call('list_notes');
  pending.end(() => {});
  await stopped;
});

it('answers nothing while its own setting is off', async () => {
  enabled.mockImplementation((id) => id !== 'mcp-server');
  await send('tools/list').expect(404);
  await call('list_notes').expect(404);
  expect(answer).not.toHaveBeenCalled();
});

it.each([
  ['the limit cannot be read', () => Promise.reject(new Error('offline'))],
  ['the limit makes no sense', () => Promise.resolve(null)],
])('refuses the request when %s', async (_case, reply) => {
  redis.eval.mockImplementation(reply);
  const { body, headers } = await call('list_notes').expect(503);
  expect(headers['retry-after']).toBe('10');
  expect(body.error.message).toContain('Try again in 10 seconds');
  expect(answer).not.toHaveBeenCalled();
});

it('logs an outage of the limit once, until it works again', async () => {
  const warned = vi.spyOn(Logger.prototype, 'warn').mockReturnValue();
  await call('list_notes').expect(200);
  for (let outage = 1; outage <= 2; outage++) {
    redis.eval.mockRejectedValue(new Error('offline'));
    await call('list_notes').expect(503);
    await call('list_notes').expect(503);
    expect(warned).toHaveBeenCalledTimes(outage);
    expect(warned.mock.calls[outage - 1][0]).toContain('offline');
    redis.eval.mockResolvedValue([1, 10_000]);
    await call('list_notes').expect(200);
  }
  warned.mockRestore();
});

it('answers when the call cannot be counted', async () => {
  redis.exec.mockRejectedValue(new Error('offline'));
  const { body } = await call('list_notes').expect(200);
  expect(body.result.structuredContent.total).toBe(1);
});

const outcomes = () =>
  redis.counted.mock.calls
    .map(([, field]) => String(field))
    .filter((field) => field.startsWith('calls/'));

it('ends a call that takes too long', async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const limit = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementation((ms) => timeout(ms === MCP_CALL_TIMEOUT_MS ? 50 : ms));
  answer.mockReturnValue(new Promise(() => {}));
  const { body } = await call('list_notes').expect(200);
  limit.mockRestore();
  expect(body.result.isError).toBe(true);
  expect(body.result.content[0].text).toBe(new ToolError('timeout').message);
  expect(outcomes()).toEqual(['calls/list_notes/timeout']);
});

it('keeps what a client sends out of the logs and the counts', async () => {
  const said = 'stake1secret question';
  const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
  const tool = catalogue.find(({ name }) => name === 'list_notes');
  const broken = vi.spyOn(tool, 'project').mockImplementation(() => {
    throw new TypeError(`${said}\n    at ${said}`);
  });
  await call('list_notes').expect(200);
  broken.mockRestore();
  await call('get_note', { id: said }).expect(200);
  await call(said).expect(200);
  await call('list_notes').expect(200);

  expect(outcomes()).toEqual([
    'calls/list_notes/failed',
    'calls/get_note/invalid_input',
    'calls/unknown/invalid_input',
    'calls/list_notes/ok',
  ]);
  // The log still says which tool broke, and where.
  expect(logged).toHaveBeenCalledOnce();
  expect(logged.mock.calls[0][0]).toMatch(
    /^list_notes failed: TypeError\n {4}at .*mcp\.spec\.ts/,
  );
  const kept = JSON.stringify([
    logged.mock.calls,
    redis.counted.mock.calls,
    redis.eval.mock.calls,
  ]);
  expect(kept).not.toContain('stake1secret');
  expect(kept).not.toContain('127.0.0.1');
  logged.mockRestore();
});
