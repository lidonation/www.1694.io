import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError, CanceledError, type AxiosResponse } from 'axios';
import { useEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import QueryProvider from '@/context/queryClientProvider';
import {
  clearSession,
  endSession,
  sessionGeneration,
  startSession,
} from '@/auth/sessionState';
import axiosInstance from '@/services/axiosInstance';
import { isOfflineRoute, offlineAnswer } from '@/lib/offline/rules';
import { resetSavedView, savedView } from '@/lib/offline/savedView';
import { readAnswer, wipeNumber } from '@/lib/offline/store';
import { wipeSavedData } from '@/lib/offline/wipe';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const unreachable = () =>
  Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK'));
const refused = (status: number) => () =>
  Promise.reject(
    new AxiosError('', '', undefined, undefined, { status } as AxiosResponse),
  );

const read = vi.fn<() => Promise<unknown>>();
let client: QueryClient;
function Reader({ of }: { of: readonly unknown[] }) {
  const current = useQueryClient();
  useEffect(() => {
    client = current;
  }, [current]);
  const { data, isError } = useQuery({
    queryKey: of,
    queryFn: read,
    retry: false,
  });
  return <p>{data ? JSON.stringify(data) : isError ? 'failed' : 'loading'}</p>;
}
const hashOf = (key: readonly unknown[]) => JSON.stringify(key);
/** Opens the site afresh, like a reload. */
function visit(key: readonly unknown[]) {
  resetSavedView();
  return render(
    <QueryProvider>
      <Reader of={key} />
    </QueryProvider>,
  );
}
async function save(key: readonly unknown[], data: unknown) {
  read.mockResolvedValue(data);
  const page = visit(key);
  await screen.findByText(JSON.stringify(data));
  await waitFor(async () =>
    expect(await readAnswer(hashOf(key))).toBeDefined(),
  );
  page.unmount();
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) });
  read.mockReset();
  await wipeSavedData();
});
afterEach(() => vi.useRealTimers());

const metadata = ['getDRepMetadataKey', 'drep1abc'];
const participation = ['getDRepParticipationKey', 'drep1abc'];

test('gives a saved answer back when the network fails, with its own time', async () => {
  await save(metadata, { bio: 'text' });
  const savedAt = Date.now();
  vi.advanceTimersByTime(HOUR);
  read.mockImplementation(unreachable);
  visit(metadata);
  await screen.findByText('{"bio":"text"}');
  expect(savedView()).toEqual({
    savedAt,
    old: false,
    hidden: false,
    stale: false,
  });
  // A refresh that fails changes neither the time nor the label.
  vi.advanceTimersByTime(HOUR);
  await act(() => client.refetchQueries());
  expect(savedView()?.savedAt).toBe(savedAt);
  // A fresh answer ends the saved view.
  read.mockResolvedValue({ bio: 'new' });
  await act(() => client.refetchQueries());
  await screen.findByText('{"bio":"new"}');
  expect(savedView()).toBeNull();
});

test.each([
  ['the server refuses', refused(503)],
  ['the request was cancelled', () => Promise.reject(new CanceledError())],
])('shows no saved answer when %s', async (_, answer) => {
  await save(metadata, { bio: 'text' });
  read.mockImplementation(answer);
  visit(metadata);
  await screen.findByText('failed');
  expect(savedView()).toBeNull();
});

test('deletes the copy of an answer that is gone', async () => {
  await save(metadata, { bio: 'text' });
  read.mockImplementation(refused(404));
  visit(metadata);
  await waitFor(async () =>
    expect(await readAnswer(hashOf(metadata))).toBeUndefined(),
  );
});

test('deletes the copy of a proposal that the site no longer has', async () => {
  const key = ['proposal-detail-page', '20'];
  await save(key, { status: 'found', value: {} });
  read.mockResolvedValue({ status: 'not-found' });
  visit(key);
  await waitFor(async () =>
    expect(await readAnswer(hashOf(key))).toBeUndefined(),
  );
});

test('figures disappear after 24 hours, and text after 30 days', async () => {
  await save(metadata, { bio: 'text' });
  await save(participation, { rate: 1 });
  read.mockImplementation(unreachable);
  vi.advanceTimersByTime(DAY - 60_000);
  let page = visit(participation);
  await screen.findByText('{"rate":1}');
  page.unmount();
  vi.advanceTimersByTime(120_000);
  page = visit(participation);
  await screen.findByText('failed');
  page.unmount();
  vi.advanceTimersByTime(7 * DAY);
  page = visit(metadata);
  await screen.findByText('{"bio":"text"}');
  expect(savedView()).toMatchObject({ old: true, hidden: false });
  page.unmount();
  vi.advanceTimersByTime(23 * DAY);
  visit(metadata);
  await screen.findByText('failed');
  expect(await readAnswer(hashOf(metadata))).toBeUndefined();
});

test('a final result keeps as long as text, and a live one does not', async () => {
  const tally = (state: string) => ({ state });
  const final = ['proposalPollTally', '20'];
  const live = ['proposalPollTally', '21'];
  await save(final, tally('final'));
  await save(live, tally('live'));
  vi.advanceTimersByTime(2 * DAY);
  read.mockImplementation(unreachable);
  const page = visit(final);
  await screen.findByText('{"state":"final"}');
  page.unmount();
  visit(live);
  await screen.findByText('failed');
});

test('drops answers of another release', async () => {
  await save(metadata, { bio: 'text' });
  read.mockImplementation(unreachable);
  // A page made at build time carries fewer settings, and is the same release.
  window.__1694_PUBLIC_ENV__ = { pdfApi: 'https://pdf.example' };
  const page = visit(metadata);
  await screen.findByText('{"bio":"text"}');
  page.unmount();
  window.__1694_PUBLIC_ENV__ = { releaseVersion: 'v9' };
  visit(metadata);
  await screen.findByText('failed');
  expect(await readAnswer(hashOf(metadata))).toBeUndefined();
  delete window.__1694_PUBLIC_ENV__;
});

test('never saves a failed result or a query that is not listed', async () => {
  for (const [key, data] of [
    [['proposal-detail-page', '20'], { status: 'failed' }],
    [
      ['proposal-detail-page', '20'],
      { status: 'found', value: { sourceFailed: true } },
    ],
    [['notes', 'all'], { note: 'private' }],
  ] as const) {
    read.mockResolvedValue(data);
    const page = visit(key);
    await screen.findByText(JSON.stringify(data));
    await wipeNumber();
    await wipeNumber();
    expect(await readAnswer(hashOf(key))).toBeUndefined();
    page.unmount();
  }
});

test('an answer that arrives after a wipe is not saved', async () => {
  let arrive!: (data: unknown) => void;
  read.mockImplementation(() => new Promise((resolve) => (arrive = resolve)));
  visit(metadata);
  await wipeNumber();
  await wipeSavedData();
  arrive({ bio: 'text' });
  await screen.findByText('{"bio":"text"}');
  await wipeNumber();
  await wipeNumber();
  expect(await readAnswer(hashOf(metadata))).toBeUndefined();
});

test('a session that ends takes its answers out of memory, not off the device', async () => {
  await save(metadata, { bio: 'text' });
  read.mockResolvedValue({ note: 'private' });
  const page = visit(['notes', 'mine']);
  await screen.findByText('{"note":"private"}');
  page.rerender(
    <QueryProvider>
      <Reader of={metadata} />
    </QueryProvider>,
  );
  startSession({} as never);
  act(() => endSession(sessionGeneration()));
  await waitFor(() =>
    expect(client.getQueryData(['notes', 'mine'])).toBeUndefined(),
  );
  expect(await readAnswer(hashOf(metadata))).toBeDefined();
  clearSession();
});

test('a send made offline fails at once and is not sent later', async () => {
  visit(metadata);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const send = vi.fn(unreachable);
  await expect(
    client
      .getMutationCache()
      .build(client, { mutationFn: send })
      .execute(undefined),
  ).rejects.toThrow('Network Error');
  window.dispatchEvent(new Event('online'));
  await client.resumePausedMutations();
  expect(send).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

test.each([
  [['getSingleDRepKey', 'stake1uxyz']],
  [['getSingleDRepKey', 'drep1abc', 7]],
  [['getSingleDRepKey']],
  [['userParticipation', '']],
  [['getDRepGovActionsVotesKey', 'drep1abc', 1, 10, { owner: 'me' }]],
  [['proposalPollEligibility', '20']],
])('refuses the key %j', (key) => expect(offlineAnswer(key)).toBeUndefined());

test.each([
  ['/dreps/drep1abc/voter', 'get', true],
  ['actions-proposals/20/poll/tally', undefined, true],
  ['/dreps/vote-rationale?url=x', 'get', true],
  ['/dreps/drep1abc/voter', 'post', false],
  ['/dreps/drep1abc/activity', 'get', false],
  ['/actions-proposals/20/eligibility', 'get', false],
  ['/auth/session', 'get', false],
  ['https://evil.example/dreps/drep1abc/voter', 'get', false],
])('asks for %s (%s) without cookies: %s', async (url, method, without) => {
  expect(isOfflineRoute(url, method)).toBe(without);
  if (url.startsWith('https:')) return;
  const adapter = vi.fn(async (config) => ({
    config,
    data: '',
    status: 200,
    statusText: '',
    headers: {},
  }));
  await axiosInstance.request({ url, method, adapter });
  expect(adapter.mock.calls[0][0].withCredentials).toBe(!without);
});
