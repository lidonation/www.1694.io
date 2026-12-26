import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BrowserAgentTools } from '@/components/providers/BrowserAgentTools';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import type { DraftTool, TrialTool } from '@/lib/webMcp';
import messages from '../../../messages/en.json';

const router = {
  bfcacheId: 'test',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
const record = { type: 'entity', id: 'lido-nation' };
const target = '/de/cardano-treasury-funded-entities/lido-nation';
const opened = { url: `${window.location.origin}${target}` };

function Editor() {
  const [text, setText] = useState('');
  useUnsavedChanges({ dirty: text !== '' });
  return (
    <input
      aria-label="Note"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

const page = (pathname: string) => (
  <AppRouterContext.Provider value={router}>
    <PathnameContext.Provider value={pathname}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          <Editor />
          <BrowserAgentTools locale="de" />
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </PathnameContext.Provider>
  </AppRouterContext.Provider>
);

type Tool = TrialTool | DraftTool;
const host = {
  tools: new Map<string, Tool>(),
  registrations: 0,
  async registerTool(tool: Tool) {
    host.registrations += 1;
    host.tools.set(tool.name, tool);
  },
};

async function mount(version: 'trial' | 'draft' = 'trial') {
  if (version === 'draft') window.toolManager = host;
  else document.modelContext = host;
  const view = render(page('/de/editor'));
  await waitFor(() => expect(host.tools.has('open_page')).toBe(true), {
    timeout: 10_000,
  });
  const show = (pathname: string) =>
    act(() => {
      history.replaceState({}, '', pathname);
      view.rerender(page(pathname));
    });
  return { tool: host.tools.get('open_page')!, show };
}

const typeNote = () =>
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Unsent text' },
  });
const pushed = () =>
  waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith(target));

beforeEach(() => {
  history.replaceState({}, '', '/de/editor');
  vi.stubGlobal('fetch', async (url: string | URL) =>
    Response.json(
      url === '/api/agent-tools' ? { enabled: true } : { slug: 'lido-nation' },
    ),
  );
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
});

afterEach(() => {
  delete window.toolManager;
  delete document.modelContext;
  host.tools.clear();
  host.registrations = 0;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('keeps the language, and answers only once the page has changed', async () => {
  const { tool, show } = await mount();
  const settled = vi.fn();
  const result = tool.execute(record);
  void result.then(settled);
  await pushed();
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(settled).not.toHaveBeenCalled();
  show(target);
  expect(await result).toEqual(opened);
});

test('answers in time when the page loads as a new document', async () => {
  const { tool } = await mount();
  const result = tool.execute(record);
  await pushed();
  window.dispatchEvent(new Event('pagehide'));
  expect(await result).toEqual(opened);
});

test('does nothing when the page is already open', async () => {
  const { tool, show } = await mount();
  show(target);
  expect(await tool.execute(record)).toEqual(opened);
  expect(router.push).not.toHaveBeenCalled();
});

test('with an unsaved note, the warning appears and the tool says it did not navigate', async () => {
  const { tool } = await mount();
  typeNote();
  const result = tool.execute(record);
  expect(await screen.findByRole('alertdialog')).toBeVisible();
  expect(await result).toEqual({
    error: expect.stringMatching(/not opened.*unsaved changes/),
  });
  expect(router.push).not.toHaveBeenCalled();
  // A second call neither answers the warning nor goes around it.
  expect(await tool.execute(record)).toHaveProperty('error');
  expect(router.push).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Note')).toHaveValue('Unsent text');
  fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
  await pushed();
});

test('the draft rejects with the reason', async () => {
  const { tool } = await mount('draft');
  typeNote();
  await expect(tool.execute(record)).rejects.toThrow(/unsaved changes/);
  expect(tool).toMatchObject({
    naturalLanguageProperties: { annotations: { effectHint: 'modifies' } },
  });
});

test('says so when the person goes to another page instead', async () => {
  const { tool, show } = await mount();
  const result = tool.execute(record);
  await pushed();
  show('/de/learn');
  expect(await result).toEqual({
    error: expect.stringMatching(/went to another one/),
  });
});

test('a cancelled call does not open the page', async () => {
  const { tool } = await mount();
  const call = new AbortController();
  call.abort(new Error('stopped by the agent'));
  await expect(tool.execute(record, { signal: call.signal })).rejects.toThrow(
    'stopped by the agent',
  );
  expect(router.push).not.toHaveBeenCalled();
});

test('a call cancelled while the page loads rejects with the reason', async () => {
  const { tool } = await mount();
  const call = new AbortController();
  const result = tool.execute(record, { signal: call.signal });
  await pushed();
  call.abort(new Error('stopped by the agent'));
  await expect(result).rejects.toThrow('stopped by the agent');
});

test('says so when the page does not open in time', async () => {
  const { tool } = await mount();
  const limits = new Map<number, AbortController>();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const limit = new AbortController();
    limits.set(ms, limit);
    return limit.signal;
  });
  const result = tool.execute(record);
  await pushed();
  limits.get(30_000)!.abort();
  expect(await result).toEqual({
    error: expect.stringMatching(/did not open in time/),
  });
});

test('opening pages and writing notes do not register the tools again', async () => {
  const { show } = await mount();
  const { registrations } = host;
  typeNote();
  show('/de/learn');
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(host.registrations).toBe(registrations);
});
