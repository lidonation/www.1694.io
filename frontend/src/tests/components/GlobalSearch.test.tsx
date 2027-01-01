// The search loads its code on demand; have it ready so only the search is timed.
import '@/lib/globalSearch';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { RecentVisitTracker } from '@/components/search/RecentVisitTracker';
import {
  clearRecentVisits,
  matchDetailRoute,
  readRecentVisits,
  titleFromDocument,
  trackVisit,
} from '@/lib/recentVisits';
import { settings } from '@/lib/settings/service';
import { renderUi } from './ui/helpers';

const state = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: '/dreps/drep1alice',
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: state.push }),
  usePathname: () => state.pathname,
}));

const metadataLookup = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: (id: string) => {
    metadataLookup(id);
    return {
      metadata: { body: { image: { contentUrl: 'https://x.test/found.png' } } },
    };
  },
}));

const hash = 'a'.repeat(64);
const bodies: Record<string, unknown> = {
  dreps: {
    data: [
      { view: 'drep1alice', given_name: 'Alice' },
      { view: 'drep1bob', given_name: null },
    ],
    totalItems: 7,
  },
  'governance-actions': {
    data: [{ id: 'gov_action1x', title: 'Ada treasury', type: 'info' }],
    totalItems: 1,
  },
  'actions-proposals': {
    groupName: 'Intersect',
    cycleLabel: '2026',
    data: [{ id: 'p-1', title: 'Ada tooling' }],
    total: 14,
  },
  surveys: { data: [{ tx_hash: hash, survey_index: 0, title: 'Ada poll' }] },
  entities: { data: [], totalItems: 0 },
};
const requested: URL[] = [];

beforeEach(async () => {
  await settings.load();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  requested.length = 0;
  clearRecentVisits();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) => {
      const url = new URL(input);
      requested.push(url);
      const key = url.pathname.replace(/^\//, '');
      if (key === 'funding-groups') return new Response('{}', { status: 500 });
      return Response.json(bodies[key]);
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  renderUi(<GlobalSearch />);
  fireEvent.click(screen.getByRole('button', { name: /Search DReps/ }));
  return screen.findByRole('combobox', { name: 'Search 1694.io' });
}

test('searches every model and links each group to its own list page', async () => {
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));

  const dreps = await screen.findByTestId('global-search-group-drep');
  expect(within(dreps).getByText('Alice')).toBeVisible();
  expect(within(dreps).getByText('7')).toBeVisible();
  expect(screen.getByTestId('global-search-group-action')).toHaveTextContent(
    'Ada treasury',
  );
  expect(screen.getByTestId('global-search-group-proposal')).toHaveTextContent(
    'Intersect · 2026',
  );
  expect(screen.getByTestId('global-search-group-survey')).toHaveTextContent(
    'Ada poll',
  );
  // An empty model is left out; a failing one says so without hiding others.
  expect(screen.queryByTestId('global-search-group-entity')).toBeNull();
  expect(screen.getByTestId('global-search-group-mbo')).toHaveTextContent(
    'could not be searched',
  );
  expect(requested.map((url) => `${url.pathname}?${url.searchParams}`)).toEqual(
    expect.arrayContaining([
      '/governance-actions?q=ada&pageSize=10',
      '/actions-proposals?search=ada',
      '/surveys?q=ada',
      '/entities?q=ada',
    ]),
  );

  fireEvent.click(screen.getByTestId('global-search-more-proposal'));
  expect(state.push).toHaveBeenCalledWith(
    '/cardano-governance-proposals?search=ada',
  );
});

test('finds a page of the site by its subject, before the other searches answer', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const input = await open();
  fireEvent.change(input, { target: { value: 'mir' } });
  const pages = await screen.findByTestId('global-search-group-page');
  expect(within(pages).getByText('Pages')).toBeVisible();
  // It has no list to open more of.
  expect(screen.queryByTestId('global-search-more-page')).toBeNull();
  fireEvent.click(
    within(pages).getByText('Treasury payments before governance'),
  );
  expect(state.push).toHaveBeenCalledWith(
    '/analytics/treasury-before-governance',
  );
});

test('a search that matches only a page does not say that nothing matches', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) => {
      const key = new URL(input).pathname.replace(/^\//, '');
      if (key === 'funding-groups') return Response.json([]);
      return Response.json({
        ...(bodies[key] as object),
        data: [],
        total: 0,
        totalItems: 0,
        cycleLabel: null,
      });
    }),
  );
  const input = await open();
  fireEvent.change(input, { target: { value: 'genesis keys' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(await screen.findByTestId('global-search-group-page')).toBeVisible();
  expect(screen.queryByText(/Nothing matches/)).toBeNull();
  fireEvent.change(input, { target: { value: 'qqqq' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(await screen.findByText(/Nothing matches/)).toBeVisible();
  expect(screen.queryByTestId('global-search-group-page')).toBeNull();
});

test('shows DRep pictures and permitted entity logos, else initials', async () => {
  const saved = { dreps: bodies.dreps, entities: bodies.entities };
  bodies.dreps = {
    data: [
      {
        view: 'drep1alice',
        given_name: 'Alice Ada',
        metadata: {
          json_metadata: {
            body: { image: { contentUrl: 'ipfs://alice' } },
          },
        },
      },
      { view: 'drep1bob', given_name: 'Bob', metadata: 'broken' },
    ],
    totalItems: 2,
  };
  bodies.entities = {
    data: [
      {
        slug: 'intersect',
        name: 'Intersect',
        logoAllowed: true,
        logo: { light: '/entity-logos/intersect.png' },
      },
      { slug: 'hidden', name: 'Hidden Co', logoAllowed: false, logo: null },
    ],
    totalItems: 2,
  };
  try {
    const input = await open();
    fireEvent.change(input, { target: { value: 'ada' } });
    await act(() => vi.advanceTimersByTimeAsync(300));

    const dreps = await screen.findByTestId('global-search-group-drep');
    const [alice, bob] = Array.from(
      dreps.querySelectorAll<HTMLElement>('[data-drep-avatar]'),
    );
    expect(alice.querySelector('img')?.getAttribute('src')).toMatch(
      /\/dreps\/media\?assetUrl=ipfs%3A%2F%2Falice$/,
    );
    expect(bob.querySelector('img')).toBeNull();
    expect(bob).toHaveTextContent('B');

    const entities = screen.getByTestId('global-search-group-entity');
    const [logo, hidden] = within(entities).getAllByTestId(
      'global-search-avatar',
    );
    expect(logo.querySelector('img')?.getAttribute('src')).toMatch(
      /\/entity-logos\/intersect\.png$/,
    );
    expect(hidden.querySelector('img')).toBeNull();
    expect(hidden).toHaveTextContent('HC');

    fireEvent.error(alice.querySelector('img')!);
    expect(alice.querySelector('img')).toBeNull();
    expect(alice).toHaveTextContent('AA');
  } finally {
    Object.assign(bodies, saved);
  }
});

test('looks up the picture of a DRep whose search row carries no metadata', async () => {
  metadataLookup.mockClear();
  const saved = { ...bodies };
  bodies.dreps = {
    data: [
      { view: 'drep1alice', given_name: 'Alice', metadataStatus: 'loaded' },
      { view: 'drep1bob', given_name: null, metadataStatus: 'unavailable' },
    ],
  };
  try {
    const input = await open();
    fireEvent.change(input, { target: { value: 'ali' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    const row = screen.getByText('Alice').closest('[cmdk-item],[role=option]')!;
    expect(row.querySelector('[data-drep-avatar] img')).toHaveAttribute('src');
    expect(new Set(metadataLookup.mock.calls.flat())).toEqual(
      new Set(['drep1alice']),
    );
  } finally {
    Object.assign(bodies, saved);
  }
});

test('hides results from the previous query during the debounce', async () => {
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText('Alice')).toBeVisible();
  fireEvent.change(input, { target: { value: 'bob' } });
  expect(screen.queryByText('Alice')).toBeNull();
  // Placeholders for the new words are there at once, so the panel never blinks
  // empty, and nothing is asked for until typing pauses.
  const dreps = screen.getByTestId('global-search-group-drep');
  expect(dreps.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
  expect(requested.some((url) => url.search.includes('bob'))).toBe(false);
  fireEvent.click(screen.getByTestId('global-search-more-action'));
  expect(state.push).toHaveBeenLastCalledWith(
    '/cardano-governance-actions?q=bob',
  );
});

test('fills each group as its own search lands, from alternating sides', async () => {
  let landDreps = (_: Response) => {};
  const answer = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation((input, init) =>
    new URL(input as URL).pathname === '/dreps'
      ? new Promise((resolve) => (landDreps = resolve))
      : answer(input, init),
  );
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));

  // The slow group keeps its placeholders and holds nobody back.
  const dreps = screen.getByTestId('global-search-group-drep');
  expect(dreps.querySelector('[data-skeleton]')).not.toBeNull();
  const action = screen.getByText('Ada treasury').closest('[data-search-hit]')!;
  expect(action.closest('[data-search-side]')).toHaveAttribute(
    'data-search-side',
    'right',
  );

  await act(async () => landDreps(Response.json(bodies.dreps)));
  const alice = await screen.findByText('Alice');
  expect(alice.closest('[data-search-side]')).toHaveAttribute(
    'data-search-side',
    'left',
  );
  expect(
    screen
      .getByTestId('global-search-group-drep')
      .querySelector('[data-skeleton]'),
  ).toBeNull();
});

test('the next query keeps the room each group needed, without reviving empty ones', async () => {
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.queryByTestId('global-search-group-entity')).toBeNull();

  fireEvent.change(input, { target: { value: 'adap' } });
  const avatars = (kind: string) =>
    screen
      .getByTestId(`global-search-group-${kind}`)
      .querySelectorAll('[data-skeleton].size-8').length;
  expect([avatars('drep'), avatars('action')]).toEqual([2, 1]);
  expect(screen.queryByTestId('global-search-group-entity')).toBeNull();
});

test('a group with no results that names its scope stays between keystrokes', async () => {
  const saved = bodies['actions-proposals'];
  bodies['actions-proposals'] = {
    groupName: 'Intersect',
    cycleLabel: '2026',
    data: [],
    total: 0,
  };
  try {
    const input = await open();
    fireEvent.change(input, { target: { value: 'ada' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    const proposals = screen.getByTestId('global-search-group-proposal');
    expect(proposals).toHaveTextContent('Intersect · 2026');

    fireEvent.change(input, { target: { value: 'adap' } });
    expect(screen.getByTestId('global-search-group-proposal')).toBe(proposals);
    expect(proposals).toHaveTextContent('Intersect · 2026');
    expect(proposals.querySelector('[data-skeleton]')).toBeNull();
  } finally {
    bodies['actions-proposals'] = saved;
  }
});

test('a letter typed and deleted leaves the results in place', async () => {
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  fireEvent.change(input, { target: { value: 'adap' } });
  fireEvent.change(input, { target: { value: 'ada' } });
  const alice = screen.getByText('Alice');

  vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText('Alice')).toBe(alice);
  expect(document.querySelector('[data-skeleton]')).toBeNull();
});

test('accepts actions with an unknown public type', async () => {
  const original = bodies['governance-actions'];
  bodies['governance-actions'] = {
    data: [{ id: 'gov_action1x', title: 'Unknown action', type: null }],
    totalItems: 1,
  };
  try {
    const input = await open();
    fireEvent.change(input, { target: { value: 'unknown' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByTestId('global-search-group-action')).toHaveTextContent(
      'Unknown action',
    );
  } finally {
    bodies['governance-actions'] = original;
  }
});

test('shows the proposal count and scope even when that cycle has no matches', async () => {
  const original = bodies['actions-proposals'];
  bodies['actions-proposals'] = {
    groupName: 'Intersect',
    cycleLabel: '2026',
    data: [],
    total: 0,
  };
  try {
    const input = await open();
    fireEvent.change(input, { target: { value: 'nothing' } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    const group = screen.getByTestId('global-search-group-proposal');
    expect(group).toHaveTextContent('Intersect · 2026');
    expect(within(group).getByText('0')).toBeVisible();
  } finally {
    bodies['actions-proposals'] = original;
  }
});

test('announces no matches while keeping the proposal scope visible', async () => {
  vi.mocked(fetch).mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === '/funding-groups') return Response.json([]);
    if (path === '/actions-proposals')
      return Response.json({
        groupName: 'Intersect',
        cycleLabel: '2026',
        data: [],
        total: 0,
      });
    return Response.json({ data: [], totalItems: 0 });
  });
  const input = await open();
  fireEvent.change(input, { target: { value: 'absent' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText('Nothing matches “absent”.')).toBeVisible();
  expect(screen.getByTestId('global-search-group-proposal')).toHaveTextContent(
    'Intersect · 2026',
  );
});

test.each([10, 5000])(
  'updates a recent visit when route metadata arrives after %i ms',
  async (delay) => {
    document.title = 'Previous record | 1694.io';
    renderUi(<RecentVisitTracker />);
    await act(() => vi.advanceTimersByTimeAsync(delay));
    document.title = 'Alice | 1694.io';
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(readRecentVisits()).toEqual([
      expect.objectContaining({ href: '/dreps/drep1alice', title: 'Alice' }),
    ]);
  },
);

test('choosing a result opens its record page', async () => {
  const input = await open();
  fireEvent.change(input, { target: { value: 'ada' } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  fireEvent.click(await screen.findByText('Alice'));
  expect(state.push).toHaveBeenCalledWith('/dreps/drep1alice');
});

test('shows recent visits before typing, and can clear them', async () => {
  trackVisit({
    kind: 'mbo',
    href: '/cardano-mbos-groups/intersect',
    title: 'Intersect',
  });
  trackVisit({ kind: 'drep', href: '/dreps/drep1alice', title: 'Alice' });
  await open();
  const recent = screen.getByTestId('global-search-recent');
  expect(
    within(recent)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['AliceDReps', 'IntersectMBOs & groups', 'Clear recent visits']);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(within(recent).getByText('Clear recent visits'));
  expect(readRecentVisits()).toEqual([]);
});

test('recent visits keep one entry per page, newest first, at most eight', () => {
  for (let i = 0; i < 10; i++)
    trackVisit({ kind: 'drep', href: `/dreps/d${i}`, title: `D${i}` }, i);
  trackVisit({ kind: 'drep', href: '/dreps/d5', title: 'D5' }, 99);
  expect(readRecentVisits().map((visit) => visit.href)).toEqual([
    '/dreps/d5',
    '/dreps/d9',
    '/dreps/d8',
    '/dreps/d7',
    '/dreps/d6',
    '/dreps/d4',
    '/dreps/d3',
    '/dreps/d2',
  ]);
});

test.each([
  ['/dreps/drep1x/votes', { kind: 'drep', href: '/dreps/drep1x' }],
  ['/dreps/list', null],
  ['/dreps/workflow', null],
  [
    '/cardano-governance-actions/gov_action1x/votes',
    { kind: 'action', href: '/cardano-governance-actions/gov_action1x' },
  ],
  [
    `/cardano-governance-surveys/${hash}/2`,
    { kind: 'survey', href: `/cardano-governance-surveys/${hash}/2` },
  ],
  ['/cardano-governance-surveys/new', null],
  [
    '/cardano-treasury-funded-entities/intersect',
    { kind: 'entity', href: '/cardano-treasury-funded-entities/intersect' },
  ],
  ['/cardano-treasury-funded-entities/intersect/edit', null],
  ['/voters/pool1x', { kind: 'voter', href: '/voters/pool1x' }],
])('%s is a record page: %j', (path, expected) => {
  expect(matchDetailRoute(path)).toEqual(expected);
});

test.each([
  ['Intersect · MBOs & Groups · 1694.io', 'Intersect'],
  ['Adapolis_Stakepool – Profile | 1694.io', 'Adapolis_Stakepool'],
  ['Reimburse Ikigai. | 1694.io', 'Reimburse Ikigai.'],
  ['1694.io', null],
])('names %s as %s', (title, expected) => {
  expect(titleFromDocument(title)).toBe(expected);
});
