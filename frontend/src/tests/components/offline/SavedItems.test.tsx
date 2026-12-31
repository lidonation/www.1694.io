import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  hashKey,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { AxiosError, type AxiosResponse } from 'axios';
import { NextIntlClientProvider } from 'next-intl';
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest';
import { SavedItemsList } from '@/components/offline/SavedItemsList';
import { SaveForOffline } from '@/components/offline/SaveForOffline';
import { locales, type Locale } from '@/constants/locales';
import { removeItem } from '@/lib/offline/items';
import { offlineAnswer } from '@/lib/offline/rules';
import { restoreItems, saveItem } from '@/lib/offline/saveItem';
import {
  clearSaved,
  readAnswer,
  savedItems,
  setKeepsItems,
  wipeNumber,
} from '@/lib/offline/store';
import { wipeSavedData } from '@/lib/offline/wipe';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../../messages/en.json';

vi.mock('@/services/requests/getProposalDetail', () => ({
  getProposalDetail: async (id: string) => proposals[id],
}));
vi.mock('@/navigation', () => ({
  Link: (props: object) => <a {...props} />,
  usePathname: () => '/',
  useRouter: () => ({}),
}));
const copy = messages.savedItems;
const site = location.origin;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const drep = 'drep1jnmmkfwpta0yuwjchw0gu6csh75vy62088egy9n67d0zc7sn83m';

const record = (group: object = {}) => ({
  record: {
    group: { slug: 'intersect', name: 'Intersect', ...group },
    cycle: { slug: '2026', state: 'open' },
    ekklesiaId: 'ek-1',
    upstreamText: {},
  },
  document: {
    id: 20,
    attributes: {
      creator: { data: { attributes: { govtool_username: 'ada' } } },
    },
  },
});
const proposals: Record<string, object> = {
  '20': {
    status: 'found',
    value: record({ mechanism: { kind: 'drep-poll' } }),
  },
};

/** The worker's side: what `savedPages.test.ts` covers in full. */
const answers = new Map<string, string>();
const asked: string[] = [];
class FakeCache {
  files = new Map<string, Response>();
  key = (request: Request | string) =>
    typeof request === 'string' ? request : request.url;
  match = async (request: Request | string) =>
    this.files.get(this.key(request))?.clone();
  keys = async () => [...this.files.keys()].map((url) => new Request(url));
  delete = async (url: string) => this.files.delete(url);
}
let stores: Map<string, FakeCache>;
const pagesKept = () =>
  [...(stores.get('1694-pages-v1')?.files.keys() ?? [])].map((url) =>
    url.replace(site, ''),
  );
async function work(
  { type, url }: { type: string; url: string },
  [port]: MessagePort[] = [],
) {
  if (type !== 'keep') return;
  const path = url.replace(site, '');
  asked.push(path);
  const state = answers.get(path) ?? 'saved';
  if (state === 'saved') {
    const kept = { at: Date.now(), wipe: await wipeNumber(), files: [] };
    if (!stores.has('1694-pages-v1'))
      stores.set('1694-pages-v1', new FakeCache());
    stores
      .get('1694-pages-v1')!
      .files.set(
        url,
        new Response('', { headers: { 'X-1694-Copy': JSON.stringify(kept) } }),
      );
  }
  port.postMessage({ state, missing: path === `/en/dreps/${drep}/votes` });
}

const refused = (status: number) =>
  Object.assign(new AxiosError('refused'), {
    response: { status } as AxiosResponse,
  });
const get = vi.spyOn(axiosInstance, 'get');
let failing: RegExp | undefined;
const side = {
  count: 0,
  powerAda: '0',
  sharePercent: '0',
  unknownPowerCount: 0,
};
const routes: [RegExp, unknown][] = [
  [/freshness$/, { stale: false }],
  [/catalyst-proposals\/ada$/, { proposals: 1 }],
  [
    /^\/actions-proposals\/20\/poll\/tally$/,
    {
      proposalId: '20',
      pollId: '1',
      state: 'live',
      snapshot: null,
      shareBasis: 'known_power',
      totalPowerAda: '0',
      yes: side,
      no: side,
      responders: [],
    },
  ],
  [/voter$/, { view: drep, type: 'drep', metadata: { json_metadata: null } }],
  [/metadata$/, { body: {} }],
  [/governance-participation$/, { rate: 1 }],
  [/rationale-rate$/, { snapshotEpoch: 1, verified: 1, votes: 2 }],
  [/budget-ballot-votes$/, []],
  [/gov-actions-votes$/, { data: [], totalPages: 3 }],
];
let client: QueryClient;

beforeEach(async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) });
  stores = new Map();
  answers.clear();
  asked.length = 0;
  failing = undefined;
  vi.stubGlobal('caches', {
    keys: async () => [...stores.keys()],
    open: async (name: string) => stores.get(name)!,
    delete: async (name: string) => stores.delete(name),
  });
  vi.stubGlobal('navigator', {
    onLine: true,
    serviceWorker: {
      ready: Promise.resolve({ active: { postMessage: work } }),
    },
  });
  get.mockImplementation(async (url) => {
    if (failing?.test(url)) throw refused(503);
    const route = routes.find(([path]) => path.test(url));
    if (!route) throw refused(404);
    return { data: route[1] };
  });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  await clearSaved();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const show = (node: React.ReactNode, locale: Locale = 'en') =>
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
const target = {
  kind: 'proposal',
  id: '20',
  locale: 'en',
  title: 'A proposal',
} as const;
const drepTarget = { ...target, kind: 'drep', id: drep, title: 'Ada' } as const;
const control = () =>
  show(<SaveForOffline kind="proposal" id="20" title="A proposal" />);
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));

test('saves a proposal with the parts nobody has opened', async () => {
  control();
  await press(copy.save);
  await screen.findByText(/^Saved for offline at/);
  const [item] = await savedItems();
  expect(item).toMatchObject({
    url: `${site}/en/cardano-governance-proposals/20`,
    title: 'A proposal',
    missing: false,
  });
  expect(pagesKept()).toEqual([
    '/en/saved',
    '/en/cardano-governance-proposals/20',
  ]);
  expect([...item.answers].sort()).toEqual(
    [
      ['cycle-freshness', 'intersect', '2026'],
      ['userParticipation', 'ada'],
      ['proposalPollTally', '20'],
    ]
      .map(hashKey)
      .sort(),
  );
  for (const hash of item.answers) expect(await readAnswer(hash)).toBeDefined();
  expect(screen.queryByRole('button', { name: copy.save })).toBeNull();
  expect(screen.getByRole('link', { name: copy.seeAll })).toBeVisible();
});

test('saves the Profile tab and every page of the Votes tab of a DRep', async () => {
  const seen: number[] = [];
  await saveItem(client, drepTarget, ({ done, total }) =>
    seen.push(done / total),
  );
  expect(seen[0]).toBe(0);
  expect(seen.at(-1)).toBe(1);
  expect(pagesKept()).toEqual([
    '/en/saved',
    `/en/dreps/${drep}`,
    `/en/dreps/${drep}/votes`,
    ...[1, 2, 3].map((page) => `/en/dreps/${drep}/votes?page=${page}`),
  ]);
  const [item] = await savedItems();
  expect(item.answers).toHaveLength(5);
  for (const hash of item.answers)
    expect(offlineAnswer((await readAnswer(hash))!.key)).toBeDefined();
  // Some rationales could not be read, and the copy says so.
  expect(item.missing).toBe(true);
  show(<SavedItemsList />);
  await screen.findByText(copy.missing);
});

test.each([
  ['an answer', () => void (failing = /poll\/tally$/), 'failed'],
  [
    'its page',
    () => void answers.set('/en/cardano-governance-proposals/20', 'failed'),
    'failed',
  ],
  ['the list', () => void answers.set('/en/saved', 'failed'), 'failed'],
  [
    'space',
    () => void answers.set('/en/cardano-governance-proposals/20', 'full'),
    'full',
  ],
  [
    'the same release',
    () => void answers.set('/en/saved', 'release'),
    'release',
  ],
] as const)(
  'is not saved without %s, and can be tried again',
  async (_, fail, problem) => {
    fail();
    control();
    await press(copy.save);
    expect(await screen.findByRole('alert')).toHaveTextContent(copy[problem]);
    expect(await savedItems()).toEqual([]);
    expect(screen.queryByText(/^Saved for offline at/)).toBeNull();
    failing = undefined;
    answers.clear();
    await press(copy.tryAgain);
    await screen.findByText(/^Saved for offline at/);
    expect(screen.queryByRole('alert')).toBeNull();
  },
);

test('says that the browser stores nothing', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  control();
  await press(copy.save);
  expect(await screen.findByRole('alert')).toHaveTextContent(copy.blocked);
});

test('a list in a browser without storage says so', async () => {
  const { indexedDB } = globalThis;
  vi.stubGlobal('caches', undefined);
  vi.stubGlobal('indexedDB', undefined);
  await saveItem(client, target).catch(() => {});
  vi.stubGlobal('indexedDB', indexedDB);
  await seed();
  show(<SavedItemsList />);
  await screen.findByText(copy.blockedTitle);
});
/** An item on the list, whatever became of its parts. */
async function seed() {
  const { changeSavedItems } = await import('@/lib/offline/store');
  await changeSavedItems(() => [
    {
      ...target,
      url: `${site}/en/cardano-governance-proposals/20`,
      pages: [`${site}/en/cardano-governance-proposals/20`],
      answers: [],
      list: `${site}/en/saved`,
      missing: false,
    },
  ]);
}

test('updating renews the copy and its time; a failed update keeps the earlier one', async () => {
  await saveItem(client, target);
  vi.advanceTimersByTime(2 * HOUR);
  show(<SavedItemsList />);
  await screen.findByText(/Dec 1, 2026, .*:00/);
  const before = screen.getByText(/^Saved for offline at/).textContent;
  failing = /tally$/;
  await press('Update A proposal');
  expect(await screen.findByRole('alert')).toHaveTextContent(copy.earlierKept);
  expect(screen.getByText(/^Saved for offline at/).textContent).toBe(before);
  failing = undefined;
  await press('Update A proposal');
  await waitFor(() =>
    expect(screen.getByText(/^Saved for offline at/).textContent).not.toBe(
      before,
    ),
  );
  expect(await savedItems()).toHaveLength(1);
});

test('removing deletes every part, except what another item needs', async () => {
  await saveItem(client, target);
  await saveItem(client, { ...target, locale: 'de', title: 'Ein Vorschlag' });
  const [, english] = await savedItems();
  show(<SavedItemsList />);
  await screen.findByText('Deutsch');
  await press('Remove A proposal');
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
  expect(pagesKept()).not.toContain('/en/cardano-governance-proposals/20');
  // The German copy shows the same answers.
  expect(await readAnswer(english.answers[0])).toBeDefined();
  await waitFor(() =>
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus(),
  );
  await press('Remove Ein Vorschlag');
  await screen.findByText(copy.emptyTitle);
  expect(await readAnswer(english.answers[0])).toBeUndefined();
});

test('never shows an item as saved when a part is gone', async () => {
  await saveItem(client, target);
  stores
    .get('1694-pages-v1')!
    .files.delete(`${site}/en/cardano-governance-proposals/20`);
  const list = show(<SavedItemsList />);
  await screen.findByText(copy.gone);
  list.unmount();
  control();
  await screen.findByText(copy.gone);
  await press(copy.saveAgain);
  await screen.findByText(/^Saved for offline at/);
  vi.advanceTimersByTime(30 * DAY);
  show(<SavedItemsList />);
  await screen.findByText(copy.gone);
});

test('says that the browser deleted everything, but not after a sign-out', async () => {
  await saveItem(client, target);
  await clearSaved();
  setKeepsItems(true);
  const list = show(<SavedItemsList />);
  await screen.findByText(copy.clearedTitle);
  list.unmount();
  await saveItem(client, target);
  await wipeSavedData();
  show(<SavedItemsList />);
  await screen.findByText(copy.emptyTitle);
  expect(await savedItems()).toEqual([]);
});

test('a sign-out while saving leaves nothing behind', async () => {
  const saving = saveItem(client, target, ({ done }) => {
    if (done === 1) void wipeSavedData();
  });
  await expect(saving).rejects.toThrow();
  expect(await savedItems()).toEqual([]);
});

test('reads again what a release dropped, once there is a connection', async () => {
  await saveItem(client, target);
  asked.length = 0;
  await restoreItems(client);
  expect(asked).toEqual([]);
  stores.clear();
  vi.stubGlobal('navigator', { ...navigator, onLine: false });
  await restoreItems(client);
  expect(asked).toEqual([]);
  vi.stubGlobal('navigator', {
    onLine: true,
    serviceWorker: {
      ready: Promise.resolve({ active: { postMessage: work } }),
    },
  });
  await restoreItems(client);
  expect(pagesKept()).toContain('/en/cardano-governance-proposals/20');
});

/** Runs `act` when the worker is asked for `path`, before it answers. */
const whenAsked = (path: string, act: () => Promise<unknown>) =>
  vi.stubGlobal('navigator', {
    onLine: true,
    serviceWorker: {
      ready: Promise.resolve({
        active: {
          postMessage: async (
            message: { type: string; url: string },
            ports?: MessagePort[],
          ) => {
            if (message.type === 'keep' && message.url === site + path)
              await act();
            await work(message, ports);
          },
        },
      }),
    },
  });

test('an item removed while it is read again stays removed', async () => {
  const path = '/en/cardano-governance-proposals/20';
  await saveItem(client, target);
  stores.clear();
  whenAsked(path, () => removeItem(site + path));
  await restoreItems(client);
  expect(await savedItems()).toEqual([]);
  expect(pagesKept()).not.toContain(path);
  expect(await readAnswer(hashKey(['proposalPollTally', '20']))).toBe(
    undefined,
  );
});

test('an item removed while another is read again is not read', async () => {
  await saveItem(client, target);
  await saveItem(client, drepTarget);
  stores.clear();
  asked.length = 0;
  whenAsked(`/en/dreps/${drep}`, () =>
    removeItem(`${site}/en/cardano-governance-proposals/20`),
  );
  await restoreItems(client);
  expect((await savedItems()).map(({ kind }) => kind)).toEqual(['drep']);
  expect(asked).not.toContain('/en/cardano-governance-proposals/20');
});

test('does not ask again for a part that does not exist', async () => {
  // As in the app, where a failed read is tried again.
  client = new QueryClient({
    defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
  });
  proposals['21'] = { status: 'found', value: record({ slug: 'none' }) };
  get.mockClear();
  await saveItem(client, { ...target, id: '21' });
  const tallies = get.mock.calls.filter(([url]) => /ek-1\/poll/.test(url));
  delete proposals['21'];
  expect(tallies).toHaveLength(1);
});

test('says when removing did not work', async () => {
  await saveItem(client, target);
  show(<SavedItemsList />);
  await screen.findByText('A proposal');
  const failure = vi
    .spyOn(IDBDatabase.prototype, 'transaction')
    .mockImplementation(() => {
      throw new Error('refused');
    });
  onTestFinished(() => failure.mockRestore());
  await press('Remove A proposal');
  expect(await screen.findByRole('alert')).toHaveTextContent(copy.removeFailed);
  await press(copy.removeAll);
  const buttons = screen.getAllByRole('button', { name: copy.removeAll });
  fireEvent.click(buttons.at(-1)!);
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  failure.mockRestore();
  expect(await savedItems()).toHaveLength(1);
});

test('removes everything after a confirmation', async () => {
  await saveItem(client, target);
  show(<SavedItemsList />);
  await press(copy.removeAll);
  await screen.findByText(copy.removeAllBody);
  const buttons = screen.getAllByRole('button', { name: copy.removeAll });
  fireEvent.click(buttons.at(-1)!);
  await screen.findByText(copy.emptyTitle);
  expect(stores.size).toBe(0);
});

test.each(locales.variants)('has every line in %s', async (locale) => {
  const { default: catalog } = await import(
    `../../../../messages/${locale}.json`
  );
  expect(Object.keys(catalog.savedItems)).toEqual(Object.keys(copy));
});
