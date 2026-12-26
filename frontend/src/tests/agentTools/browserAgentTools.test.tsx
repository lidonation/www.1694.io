import { StrictMode } from 'react';
import { configure, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { BrowserAgentTools } from '@/components/providers/BrowserAgentTools';
import { pageUrlSchema } from '../../../../packages/agent-tools/src/fields';
import { defineTool } from '../../../../packages/agent-tools/src/tool';

// The first registration loads the whole catalogue, which takes over the default
// second on a busy machine.
configure({ asyncUtilTimeout: 4_000 });

const mocks = vi.hoisted(() => ({ tools: [] as unknown[], loaded: vi.fn() }));
vi.mock('../../../../packages/agent-tools/src/catalogue', async (original) => {
  mocks.loaded();
  return { ...(await original<object>()), browserCatalogue: mocks.tools };
});

const sample = (name: string, untrustedContent: boolean) =>
  defineTool({
    name,
    description: `Reads ${name}.`,
    input: z.object({ id: z.string() }),
    output: z.object({ url: pageUrlSchema, title: z.string() }),
    annotations: { readOnly: true, untrustedContent },
    read: ({ id }, fetcher) =>
      fetcher.get(['samples', id], z.object({ title: z.string() })),
    project: ({ title }, { input, pageUrl }) => ({
      url: pageUrl('samples', input.id),
      title,
    }),
  });

type Registered = {
  name: string;
  execute(input: unknown, options?: { signal: AbortSignal }): Promise<unknown>;
} & Record<string, unknown>;

/** Follows the registration steps of the draft, which Chrome 160 shares. */
function fakeHost(refuse?: string) {
  const tools = new Map<string, Registered>();
  return {
    tools,
    registerTool: vi.fn(
      async (tool: Registered, { signal }: { signal: AbortSignal }) => {
        signal.throwIfAborted();
        if (tool.name === refuse) throw new TypeError(`refused ${refuse}`);
        if (tools.has(tool.name))
          throw new DOMException('Duplicate tool name', 'InvalidStateError');
        tools.set(tool.name, tool);
        signal.addEventListener('abort', () => tools.delete(tool.name));
      },
    ),
    waitForToolsUntil: vi.fn((ready: Promise<unknown>) => void ready),
  };
}

type Version = 'trial' | 'draft';
const install = (
  version: Version,
  host: Partial<ReturnType<typeof fakeHost>>,
) =>
  version === 'draft'
    ? Object.assign(window, { toolManager: host })
    : Object.assign(document, { modelContext: host });

const versions: Version[] = ['trial', 'draft'];
const fetchMock = vi.fn<typeof fetch>();
const settingUrl = '/api/agent-tools';
/** The answer of the off switch; every other request goes to `fetchMock`. */
let readSetting: () => Promise<Response>;
const names = (host: ReturnType<typeof fakeHost>) => [...host.tools.keys()];

beforeEach(() => {
  mocks.tools.splice(
    0,
    Infinity,
    sample('get_public', false),
    sample('get_written', true),
  );
  readSetting = async () => Response.json({ enabled: true });
  vi.stubGlobal('fetch', (...args: Parameters<typeof fetch>) =>
    args[0] === settingUrl ? readSetting() : fetchMock(...args),
  );
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  delete window.toolManager;
  delete document.modelContext;
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// First, because a module is evaluated only once per file.
test('does nothing, and loads no catalogue, in a browser without WebMCP', async () => {
  render(<BrowserAgentTools locale="en" />);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(mocks.loaded).not.toHaveBeenCalled();
  expect(console.error).not.toHaveBeenCalled();
});

test.each(versions)(
  '%s: a page loaded while the setting is off registers nothing',
  async (version) => {
    const host = fakeHost();
    install(version, host);
    readSetting = async () => Response.json({ enabled: false });
    render(<BrowserAgentTools locale="en" />);
    await host.waitForToolsUntil.mock.calls[0][0];
    expect(host.registerTool).not.toHaveBeenCalled();
    expect(mocks.loaded).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  },
);

test.each([
  ['fails', async () => new Response('', { status: 503 })],
  ['is not understood', async () => Response.json({ enabled: 'false' })],
])('registers nothing when the setting %s', async (_label, answer) => {
  const host = fakeHost();
  install('trial', host);
  readSetting = answer;
  render(<BrowserAgentTools locale="en" />);
  await host.waitForToolsUntil.mock.calls[0][0];
  expect(host.registerTool).not.toHaveBeenCalled();
});

test('registers with modelContext, with the trial annotations', async () => {
  const host = fakeHost();
  install('trial', host);
  render(<BrowserAgentTools locale="en" />);
  // The first registration loads the module, which can take over a second.
  await waitFor(
    () => expect(names(host)).toEqual(['get_public', 'get_written']),
    { timeout: 10_000 },
  );
  expect(host.tools.get('get_written')).toMatchObject({
    description: 'Reads get_written.',
    inputSchema: { type: 'object', required: ['id'] },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
  });
  expect(host.tools.get('get_public')).toMatchObject({
    annotations: { readOnlyHint: true, untrustedContentHint: false },
  });
});

test('registers with toolManager, with the draft annotations', async () => {
  const host = fakeHost();
  install('draft', host);
  render(<BrowserAgentTools locale="en" />);
  await waitFor(() =>
    expect(names(host)).toEqual(['get_public', 'get_written']),
  );
  expect(host.tools.get('get_written')).toMatchObject({
    naturalLanguageProperties: {
      description: 'Reads get_written.',
      inputSchema: { type: 'object', required: ['id'] },
      outputSchema: { type: 'object', required: ['url', 'title'] },
      annotations: { effectHint: 'none', outputTrustHint: 'untrusted' },
    },
  });
  expect(host.tools.get('get_public')).toMatchObject({
    naturalLanguageProperties: {
      annotations: { effectHint: 'none', outputTrustHint: 'unknown' },
    },
  });
});

test('uses only the newer version when a browser has both', async () => {
  const draft = fakeHost();
  const trial = fakeHost();
  install('draft', draft);
  install('trial', trial);
  render(<BrowserAgentTools locale="en" />);
  await waitFor(() => expect(draft.tools.size).toBe(2));
  expect(trial.registerTool).not.toHaveBeenCalled();
});

test.each(versions)('%s: exposes tools to no other origin', async (version) => {
  const host = fakeHost();
  install(version, host);
  render(<BrowserAgentTools locale="en" />);
  await waitFor(() => expect(host.tools.size).toBe(2));
  for (const [, options] of host.registerTool.mock.calls)
    expect(Object.keys(options)).toEqual(['signal']);
});

test.each(versions)(
  '%s: one refused registration removes the others',
  async (version) => {
    const host = fakeHost('get_written');
    install(version, host);
    render(<BrowserAgentTools locale="en" />);
    await waitFor(() => expect(console.error).toHaveBeenCalledOnce());
    expect(host.registerTool).toHaveBeenCalledTimes(2);
    expect(names(host)).toEqual([]);
  },
);

test('holds agents back until every tool is registered', async () => {
  const host = fakeHost();
  install('trial', host);
  render(<BrowserAgentTools locale="en" />);
  expect(host.waitForToolsUntil).toHaveBeenCalledOnce();
  expect(host.tools.size).toBe(0);
  await host.waitForToolsUntil.mock.calls[0][0];
  expect(host.tools.size).toBe(2);
});

test('registers where waitForToolsUntil does not exist', async () => {
  const { waitForToolsUntil: _, ...older } = fakeHost();
  install('trial', older);
  render(<BrowserAgentTools locale="en" />);
  await waitFor(() => expect(older.tools.size).toBe(2));
});

test.each(versions)(
  '%s: a locale change or a remount leaves one registration per tool',
  async (version) => {
    const host = fakeHost();
    install(version, host);
    fetchMock.mockImplementation(async () => Response.json({ title: 'x' }));
    const { rerender, unmount } = render(<BrowserAgentTools locale="en" />, {
      wrapper: StrictMode,
    });
    await waitFor(() => expect(host.tools.size).toBe(2));
    rerender(<BrowserAgentTools locale="en" />);
    rerender(<BrowserAgentTools locale="de" />);
    await waitFor(async () =>
      expect(await host.tools.get('get_public')?.execute({ id: 'a' })).toEqual({
        url: `${window.location.origin}/de/samples/a`,
        title: 'x',
      }),
    );
    expect(names(host)).toEqual(['get_public', 'get_written']);
    unmount();
    expect(names(host)).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  },
);

const registered = async (version: Version) => {
  const host = fakeHost();
  install(version, host);
  render(<BrowserAgentTools locale="en" />);
  await waitFor(() => expect(host.tools.size).toBe(2));
  return host.tools.get('get_public')!;
};

test.each(versions)(
  '%s: cancelling a call aborts its request, which carries no session',
  async (version) => {
    const tool = await registered(version);
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init!.signal!.addEventListener('abort', () =>
            reject(init!.signal!.reason),
          ),
        ),
    );
    const call = new AbortController();
    const result = tool.execute({ id: 'a' }, { signal: call.signal });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://api.example/samples/a');
    expect(init!.credentials).toBe('omit');
    call.abort(new Error('stopped by the agent'));
    await expect(result).rejects.toThrow('stopped by the agent');
    expect(init!.signal!.aborted).toBe(true);
  },
);

const failures = [
  {
    failure: 'an outage',
    response: () =>
      new Response('', { status: 503, headers: { 'retry-after': '30' } }),
    reason: /could not read .* there is none\. Try again in 30 seconds\.$/,
  },
  {
    failure: 'a missing record',
    response: () => new Response('', { status: 404 }),
    reason: /^Nothing was found for this input\.$/,
  },
];

test.each(failures)(
  'trial: $failure is a declared error result, because Chrome drops the reason of a rejection',
  async ({ response, reason }) => {
    const tool = await registered('trial');
    fetchMock.mockImplementation(async () => response());
    expect(await tool.execute({ id: 'a' })).toEqual({
      error: expect.stringMatching(reason),
    });
    expect(tool.outputSchema).toMatchObject({
      type: 'object',
      anyOf: [{ required: ['url', 'title'] }, { required: ['error'] }],
    });
  },
);

test.each(failures)(
  'draft: $failure rejects with the reason',
  async ({ response, reason }) => {
    const tool = await registered('draft');
    fetchMock.mockImplementation(async () => response());
    await expect(tool.execute({ id: 'a' })).rejects.toThrow(reason);
  },
);
