import { handles } from '../utils/visibleHandleMock';
const metricsMock = vi.hoisted(() => ({
  epoch: undefined as number | undefined,
}));
vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({
    metrics: { votingPower: { total: 1000000000 }, epoch: metricsMock.epoch },
  }),
}));
import { beforeEach, describe, test, expect, vi } from 'vitest';
import React from 'react';
import {
  fireEvent,
  render as rtlRender,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';
import DRepsTable from '@/components/molecules/DRepsTable';
import {
  drepInitials,
  drepListName,
  drepMediaUrl,
  shortenDRepId,
} from '@/lib/drepListIdentity';
import { expectNoAxeViolations } from './ui/helpers';
import { directoryPageSize, parseDirectoryState } from '@/lib/directory';

const render = (element: React.ReactNode) =>
  rtlRender(element, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="en" messages={en}>
        {children}
      </NextIntlClientProvider>
    ),
  });

const delegationState = vi.hoisted(() => ({
  connected: false,
  stake: 'alice' as string | null,
  delegation: null as {
    drep_raw: string | null;
    drep_view: string | null;
    has_script: boolean;
    tx_hash: null;
  } | null,
  loading: false,
  error: false,
  name: 'Ada Lovelace' as string | null,
  query: vi.fn(),
  lookup: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: delegationState.connected,
      stakeKey: delegationState.stake,
    },
  }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: (key: string | undefined) => {
    delegationState.query(key);
    return {
      currentDelegation: delegationState.delegation,
      isCurrentDelegationLoading: delegationState.loading,
      isCurrentDelegationError: delegationState.error,
    };
  },
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: (id: string | undefined) => {
    delegationState.lookup(id);
    return { dRep: { drep_name: delegationState.name } };
  },
}));
beforeEach(() => {
  Object.assign(delegationState, {
    connected: false,
    stake: 'alice',
    delegation: null,
    loading: false,
    error: false,
    name: 'Ada Lovelace',
  });
  delegationState.query.mockClear();
  delegationState.lookup.mockClear();
});

const metadataLookup = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: (id: string) => {
    metadataLookup(id);
    return {
      metadata: { body: { image: { contentUrl: 'https://x.test/found.png' } } },
    };
  },
}));

const matchState = vi.hoisted(() => ({
  value: null as ReturnType<
    typeof import('@/components/directory/DirectoryMatchProvider').useDirectoryMatch
  >,
}));
vi.mock('@/components/directory/DirectoryMatchProvider', () => ({
  useDirectoryMatch: () => matchState.value,
}));
beforeEach(() => {
  matchState.value = null;
});

const queryResult = vi.hoisted(() => ({
  loading: false,
  error: false,
  epoch: undefined as number | undefined,
}));
const navigation = vi.hoisted(() => ({ params: '', replace: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(navigation.params),
  usePathname: () => '/en/dreps/list',
  useRouter: () => ({ replace: navigation.replace }),
}));
beforeEach(() => {
  navigation.params = '';
  navigation.replace.mockClear();
  metricsMock.epoch = undefined;
  queryResult.epoch = undefined;
});

const mockDReps = {
  data: [
    {
      view: 'drep_always_no_confidence',
      type: 'voting_option',
      active: true,
      retired: false,
      voting_power: 131769490.12,
      live_stake: 131769490.12,
      delegation_vote_count: 206967,
      governance_vote_count: 0,
      given_name: null,
    },
    {
      view: 'drep1ytfwpmt2fvdnyvlswyjyggpf8unnamedexample0000000000',
      type: 'drep',
      active: true,
      retired: false,
      voting_power: 1000,
      live_stake: 1100,
      delegation_vote_count: 12,
      governance_vote_count: 0,
      given_name: null,
    },
    {
      view: 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
      type: 'drep',
      active: true,
      retired: false,
      voting_power: 500,
      live_stake: 500,
      delegation_vote_count: 4,
      governance_vote_count: 155,
      given_name: 'YUTA',
      chainId: '22' + 'ab'.repeat(28),
    },
  ],
  currentPage: 1,
  totalPages: 1,
  totalItems: 3,
};

vi.mock('@/hooks/useGetDRepsQuery', () => ({
  useGetDRepsQuery: () => ({
    DReps: { ...mockDReps, epoch: queryResult.epoch },
    isDRepsLoading: queryResult.loading,
    isError: queryResult.error,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: vi.fn() }),
}));
const row = (view: string) =>
  within(screen.getByRole('table')).getByTestId(`drep-id-${view}`);

describe('DRepsTable listing polish (cardano.org review)', () => {
  test('voting option shows its readable name, no truncated ID and no vote count', () => {
    render(<DRepsTable />);
    const option = row('drep_always_no_confidence');
    expect(
      within(option).getByText('Always No Confidence'),
    ).toBeInTheDocument();
    expect(
      within(option).getAllByText('Automatic option').length,
    ).toBeGreaterThan(0);
    expect(option.textContent).not.toMatch(/\.\.\.\.\.\.\./);
    expect(option.textContent).not.toMatch(/Votes/);
    expect(option.textContent).not.toMatch(/Active0|^0$/);
    // A bare "0" must not leak from a falsy vote count.
    const cell = option.querySelector('td');
    expect(cell?.textContent?.trim().endsWith('0')).toBe(false);
  });

  test('DRep without a name shows its ID once, not again as a name', () => {
    render(<DRepsTable />);
    const unnamed = row(
      'drep1ytfwpmt2fvdnyvlswyjyggpf8unnamedexample0000000000',
    );
    expect(within(unnamed).getAllByText(/drep1ytfwp/)).toHaveLength(1);
    expect(within(unnamed).getByText('0')).toBeInTheDocument();
  });

  test('does not show a voting-power share against figures from another epoch', () => {
    queryResult.epoch = 1200;
    metricsMock.epoch = 1199;
    const view = render(<DRepsTable />);
    expect(
      within(screen.getByRole('table')).queryByText('<0.01%'),
    ).not.toBeInTheDocument();
    metricsMock.epoch = 1200;
    view.rerender(<DRepsTable />);
    expect(
      within(screen.getByRole('table')).getAllByText('<0.01%').length,
    ).toBeGreaterThan(0);
  });

  test('no 0% suffix when live stake matches voting power; real change shown', () => {
    render(<DRepsTable />);
    expect(screen.queryByText(/^0%$/)).not.toBeInTheDocument();
    const named = row(
      'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
    );
    expect(named.querySelectorAll('td')[4].textContent).not.toMatch(/%/);
    expect(named.querySelectorAll('td')[5]).toHaveTextContent('—');
    const changed = row(
      'drep1ytfwpmt2fvdnyvlswyjyggpf8unnamedexample0000000000',
    );
    expect(within(changed).getAllByText('+10%')[0]).toBeInTheDocument();
  });
});

test('rows expose locale-prefixed profile links and the same response count', () => {
  render(<DRepsTable resultCountState={parseDirectoryState({})} />);
  expect(
    within(screen.getByRole('table')).getByText('YUTA').closest('a'),
  ).toHaveAttribute(
    'href',
    '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w/timeline',
  );
  expect(screen.getByText('3 DReps')).toBeInTheDocument();
});

test('the result count is hidden unless parsed directory state is passed', () => {
  render(<DRepsTable />);
  expect(screen.getByText('3 DReps').closest('div')).toHaveClass('sr-only');
});

test('ID abbreviation keeps 13 and 5 characters with a single ellipsis', () => {
  const id = mockDReps.data[1].view;
  expect(shortenDRepId(id)).toBe(`${id.slice(0, 13)}…${id.slice(-5)}`);
  expect(shortenDRepId('short')).toBe('short');
  expect(shortenDRepId('1234567890123456789')).toBe('1234567890123456789');
});

test('identity is name then ID, with initials or a dash, and separate copy control', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  render(<DRepsTable />);
  const named = row(mockDReps.data[2].view);
  expect(within(named).getByText('Y')).toBeInTheDocument();
  const unnamed = row(mockDReps.data[1].view);
  expect(within(unnamed).getByText('No name provided')).toHaveClass(
    'text-text-secondary',
  );
  expect(unnamed.querySelector('[data-handle-slot]')).toHaveClass(
    'pointer-events-none',
  );
  const copy = within(named).getByRole('button', { name: /Copy DRep ID/ });
  expect(copy.closest('a')).toBeNull();
  fireEvent.click(copy);
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(mockDReps.data[2].view),
  );
  expect(navigation.replace).not.toHaveBeenCalled();
});

test('automatic option has explicit identity, no copy or ID, and a votes dash', () => {
  render(<DRepsTable />);
  const option = row(mockDReps.data[0].view);
  expect(
    within(option).getByText('Not a person: a fixed vote on every action'),
  ).toBeInTheDocument();
  expect(
    within(option).queryByRole('button', { name: /Copy/ }),
  ).not.toBeInTheDocument();
  expect(option).toHaveClass('bg-accent/10', 'border-s-accent');
  expect(option.querySelector('td:last-child')).toHaveTextContent('—');
});

test('without a search only live stake is an alternate sortable heading', () => {
  render(<DRepsTable sort="voting_power" order="desc" />);
  const table = screen.getByRole('table');
  fireEvent.click(within(table).getByRole('button', { name: 'Live stake' }));
  expect(navigation.replace.mock.lastCall?.[0]).toContain('sort=live_stake');
  expect(within(table).queryAllByRole('button', { name: 'Votes' })).toEqual([]);
  expect(
    within(table).getByRole('columnheader', { name: 'Voting power' }),
  ).toHaveAttribute('aria-sort', 'descending');
});

test('the four numeric headings sort the API and URL, preserving filters and resetting page', () => {
  navigation.params = 's=ada&on_chain=inactive&page=3';
  const { rerender } = render(
    <DRepsTable query="ada" sort="voting_power" order="desc" />,
  );
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('columnheader')).toHaveLength(8);
  fireEvent.click(within(table).getByRole('button', { name: 'Voting power' }));
  const params = new URLSearchParams(
    navigation.replace.mock.calls[0][0].split('?')[1],
  );
  expect(Object.fromEntries(params)).toEqual({
    s: 'ada',
    on_chain: 'inactive',
    page: '1',
    sort: 'voting_power',
    order: 'asc',
  });
  rerender(<DRepsTable query="ada" sort="voting_power" order="asc" />);
  expect(
    within(table).getByRole('columnheader', { name: 'Voting power' }),
  ).toHaveAttribute('aria-sort', 'ascending');
  fireEvent.click(within(table).getByRole('button', { name: 'Voting power' }));
  expect(navigation.replace.mock.lastCall?.[0]).toContain('order=desc');
  for (const [name, key] of [
    ['Live stake', 'live_stake'],
    ['Delegators', 'delegators'],
    ['Votes', 'votes'],
  ]) {
    fireEvent.click(within(table).getByRole('button', { name }));
    const next = new URLSearchParams(
      navigation.replace.mock.lastCall?.[0].split('?')[1],
    );
    expect(next.get('page')).toBe('1');
    expect(next.get('sort')).toBe(key);
    expect(next.get('order')).toBe('desc');
  }
});

test('cards contain the identity followed by four labelled figure pairs', () => {
  render(<DRepsTable />);
  const card = screen.getByTestId(`drep-id-${mockDReps.data[2].view}-card`);
  expect(
    within(card).getByRole('heading', { level: 3, name: 'YUTA' }),
  ).toBeInTheDocument();
  expect([...card.querySelectorAll('dt')].map((n) => n.textContent)).toEqual([
    'Voting power',
    'Live stake',
    'Delegators',
    'Votes',
  ]);
  expect(card.querySelectorAll('dd')).toHaveLength(4);
});

test('retired and script-based identities expose their textual status and marks', () => {
  const drep = mockDReps.data[2];
  const original = { ...drep };
  Object.assign(drep, { active: true, retired: true, type: 'scripted' });
  try {
    const { rerender } = render(<DRepsTable includeRetired="true" />);
    const status = row(drep.view).querySelector(
      'td:nth-child(2)',
    ) as HTMLElement;
    expect(within(status).getByText('Inactive')).toBeInTheDocument();
    expect(within(status).getByText('Retired')).toBeInTheDocument();
    expect(within(status).getByText('Script-based')).toBeInTheDocument();
    expect(status.querySelectorAll('[data-mark]')).toHaveLength(3);
    rerender(<DRepsTable />);
    expect(
      within(row(drep.view)).queryByText('Retired'),
    ).not.toBeInTheDocument();
  } finally {
    Object.assign(drep, original);
  }
});

test('exact currency is keyboard focusable and exposed to assistive technology', () => {
  render(<DRepsTable />);
  const exact = within(row(mockDReps.data[0].view)).getAllByRole('img', {
    name: '₳\u00a0131,769,490.12',
  });
  expect(exact).toHaveLength(2);
  expect(exact[0]).toHaveAttribute('tabindex', '0');
  expect(exact[0]).toHaveTextContent('₳ 131.77M');
});

test('paging preserves the URL and waits for the new response before focusing the result count', async () => {
  mockDReps.totalPages = 5;
  navigation.params = 's=ada&sort=votes&order=asc&page=1';
  const { rerender } = render(
    <DRepsTable resultCountState={parseDirectoryState({})} />,
  );
  try {
    const previous = screen.getByRole('table');
    const next = screen.getByRole('button', { name: 'Next' });
    fireEvent.click(next);
    expect(screen.getByRole('table')).toBe(previous);
    expect(screen.getByText('Loading page 2…')).toHaveAttribute(
      'role',
      'status',
    );
    fireEvent.click(next);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      '/en/dreps/list?s=ada&sort=votes&order=asc&page=2',
      { scroll: false },
    );
    expect(document.activeElement).not.toBe(
      document.getElementById('directory-result-count'),
    );
    // Next commits the new URL together with the new server props.
    navigation.params = 's=ada&sort=votes&order=asc&page=2';
    mockDReps.currentPage = 2;
    rerender(
      <DRepsTable
        page={2}
        resultCountState={parseDirectoryState({ page: '2' })}
      />,
    );
    await waitFor(() =>
      expect(document.getElementById('directory-result-count')).toHaveFocus(),
    );
  } finally {
    mockDReps.currentPage = 1;
    mockDReps.totalPages = 1;
  }
});

test('loading, empty and failed responses stay usable without pagination', () => {
  const original = mockDReps.data;
  queryResult.loading = true;
  const { container, rerender } = render(<DRepsTable />);
  expect(screen.getByRole('status')).toHaveClass('sr-only');
  const loaderRows = container.querySelectorAll(
    '[data-directory-loader-row="table"]',
  );
  expect(loaderRows).toHaveLength(directoryPageSize);
  expect(loaderRows[0]).toHaveClass('h-[92px]', 'lg:h-[68px]');
  expect(
    container.querySelectorAll('[data-directory-loader-row="card"]'),
  ).toHaveLength(directoryPageSize);
  queryResult.loading = false;
  mockDReps.data = [];
  rerender(<DRepsTable />);
  expect(
    screen.getByRole('heading', { name: 'No DReps match' }),
  ).toBeInTheDocument();
  queryResult.error = true;
  rerender(<DRepsTable />);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load the DReps',
  );
  expect(
    screen.queryByRole('navigation', { name: 'Pagination' }),
  ).not.toBeInTheDocument();
  mockDReps.data = original;
  queryResult.error = false;
});

test('a search row without its metadata looks its picture up; other rows do not', () => {
  metadataLookup.mockClear();
  const drep = mockDReps.data[2];
  const saved = { ...drep };
  Object.assign(drep, { metadata: null, metadataStatus: 'loaded' });
  try {
    render(<DRepsTable />);
    expect(row(drep.view).querySelector('img')).toHaveAttribute('src');
    expect(new Set(metadataLookup.mock.calls.flat())).toEqual(
      new Set([drep.view]),
    );
  } finally {
    for (const key of Object.keys(drep)) delete (drep as never)[key];
    Object.assign(drep, saved);
  }
});

test('a broken metadata picture falls back to initials, including non-Latin scripts', () => {
  const drep = mockDReps.data[2];
  Object.assign(drep, {
    given_name: '山田 太郎',
    metadata: {
      json_metadata: {
        body: { image: { contentUrl: 'https://example.test/avatar.png' } },
      },
    },
  });
  try {
    render(<DRepsTable />);
    const entry = row(drep.view);
    const image = entry.querySelector('img')!;
    expect(image).toHaveAttribute('alt', '');
    fireEvent.error(image);
    expect(entry.querySelector('img')).toBeNull();
    expect(within(entry).getByText('山太')).toBeInTheDocument();
    expect(
      within(entry).getByRole('link', { name: '山田 太郎' }),
    ).toHaveAttribute('href', `/en/dreps/${drep.view}/timeline`);
  } finally {
    drep.given_name = 'YUTA';
    Reflect.deleteProperty(drep, 'metadata');
  }
});

test.each(['https://example.test/avatar.png', 'ipfs://bafkreiexampleavatar'])(
  'metadata picture %s loads through the media proxy, never the DRep host',
  (contentUrl) => {
    const drep = mockDReps.data[2];
    Object.assign(drep, {
      metadata: { json_metadata: { body: { image: { contentUrl } } } },
    });
    try {
      render(<DRepsTable />);
      const src = row(drep.view).querySelector('img')!.getAttribute('src')!;
      const url = new URL(src, 'http://localhost');
      expect(url.pathname).toBe('/dreps/media');
      expect(url.searchParams.get('assetUrl')).toBe(contentUrl);
    } finally {
      Reflect.deleteProperty(drep, 'metadata');
    }
  },
);

test.each([null, undefined, 42, {}, '  '])(
  'malformed or blank metadata picture %j has no image source',
  (contentUrl) => expect(drepMediaUrl(contentUrl)).toBeUndefined(),
);

test.each([null, undefined, 42, false, {}, [], '  '])(
  'malformed or blank metadata name %j uses the missing-name fallback',
  (name) => {
    expect(drepListName(name)).toBeNull();
    expect(drepInitials(name)).toBe('—');
  },
);

test('table and card semantics have no detectable accessibility violations', async () => {
  const { container } = render(
    <DRepsTable resultCountState={parseDirectoryState({})} />,
  );
  await expectNoAxeViolations(container);
});

const delegateTo = (id = 'legacy', raw: string | null = 'ab'.repeat(28)) => {
  delegationState.connected = true;
  delegationState.delegation = {
    drep_view: id,
    drep_raw: raw,
    has_script: false,
    tx_hash: null,
  };
};
test('marks the legacy credential match in the table and card, before status', () => {
  delegateTo();
  render(<DRepsTable />);
  const marked = row(mockDReps.data[2].view);
  expect(marked).toHaveClass('bg-action-primary/10', 'border-s-action-primary');
  expect(
    within(marked)
      .getAllByText('Your DRep')
      .every((badge) =>
        badge.closest('span')?.classList.contains('bg-action-primary'),
      ),
  ).toBe(true);
  expect(marked.textContent).toMatch(/Your DRep.*Active/);
  expect(
    within(screen.getByRole('table')).getAllByText('Your DRep'),
  ).toHaveLength(2);
  const card = screen.getByTestId(`drep-id-${mockDReps.data[2].view}-card`);
  expect(card).toHaveClass('bg-action-primary/10', 'border-s-action-primary');
  expect(within(card).getByText('Your DRep')).toBeInTheDocument();
  expect(
    screen.queryByText('They are not on this page of the list.'),
  ).not.toBeInTheDocument();
  expect(delegationState.lookup).toHaveBeenLastCalledWith(undefined);
});
test('off-page note has the resolved name and stable profile link, falls back to shortened ID', () => {
  delegateTo(
    'drep1offpage00000000000000000000000000000000000000000',
    'cd'.repeat(28),
  );
  const h = render(<DRepsTable query="filter" page={2} />);
  const name = screen.getByText('Ada Lovelace');
  expect(name.closest('p')).toHaveTextContent('You delegate to Ada Lovelace');
  expect(name).toHaveAttribute('translate', 'no');
  expect(name).toHaveAttribute('lang', '');
  expect(
    screen.getByRole('link', { name: 'Open their profile' }),
  ).toHaveAttribute(
    'href',
    `/en/dreps/${delegationState.delegation!.drep_view}/timeline`,
  );
  expect(screen.queryByText('Your DRep')).not.toBeInTheDocument();
  delegationState.name = null;
  h.rerender(<DRepsTable />);
  expect(
    screen.getByText('drep1offpage0…00000').closest('p'),
  ).toHaveTextContent('You delegate to drep1offpage0…00000');
});
test.each(['drep_always_abstain', 'drep_always_no_confidence'])(
  'automatic delegation %s retains its accent when shown',
  (id) => {
    const previous = mockDReps.data[0].view;
    mockDReps.data[0].view = id;
    try {
      delegateTo(id, null);
      render(<DRepsTable />);
      const marked = row(id);
      expect(marked).toHaveClass('bg-accent/10', 'border-s-accent');
      expect(marked).not.toHaveClass('bg-action-primary/10');
      expect(within(marked).getAllByText('Your DRep').length).toBeGreaterThan(
        0,
      );
      expect(
        within(marked).getAllByText('Automatic option').length,
      ).toBeGreaterThan(0);
    } finally {
      mockDReps.data[0].view = previous;
    }
  },
);
test('sign-out, missing key, missing delegation and query faults never show stale marks or notes', () => {
  delegateTo();
  const h = render(<DRepsTable />);
  for (const state of [
    { connected: false },
    { connected: true, stake: null },
    { stake: 'alice', loading: true },
    { loading: false, error: true },
    { error: false, delegation: null },
  ]) {
    Object.assign(delegationState, state);
    h.rerender(<DRepsTable />);
    expect(screen.queryByText('Your DRep')).not.toBeInTheDocument();
    expect(
      screen.queryByText('They are not on this page of the list.'),
    ).not.toBeInTheDocument();
  }
});
test('does not claim a delegation is off-page until the list finishes loading', () => {
  delegateTo('offpage', 'cd'.repeat(28));
  queryResult.loading = true;
  try {
    render(<DRepsTable />);
    expect(
      screen.queryByText('They are not on this page of the list.'),
    ).not.toBeInTheDocument();
  } finally {
    queryResult.loading = false;
  }
});

test('only the first row is marked even if a second encoding slips into the list', () => {
  delegateTo();
  const old = mockDReps.data[1];
  mockDReps.data[1] = { ...old, chainId: 'ab'.repeat(28) } as typeof old;
  try {
    render(<DRepsTable />);
    expect(row(mockDReps.data[1].view)).toHaveClass('bg-action-primary/10');
    expect(row(mockDReps.data[2].view)).not.toHaveClass('bg-action-primary/10');
  } finally {
    mockDReps.data[1] = old;
  }
});
test('refreshed delegation moves the mark without remounting or reloading', () => {
  delegateTo();
  const h = render(<DRepsTable />);
  expect(row(mockDReps.data[2].view)).toHaveClass('bg-action-primary/10');
  delegateTo('drep_always_no_confidence', null);
  h.rerender(<DRepsTable />);
  expect(
    within(row(mockDReps.data[2].view)).queryByText('Your DRep'),
  ).not.toBeInTheDocument();
  expect(
    within(row('drep_always_no_confidence')).getAllByText('Your DRep'),
  ).toHaveLength(2);
});
test('the signed-out query receives no stake key and does no profile lookup', () => {
  render(<DRepsTable />);
  expect(delegationState.query).toHaveBeenLastCalledWith(undefined);
  expect(delegationState.lookup).toHaveBeenLastCalledWith(undefined);
});

const directoryCatalogs = { en, de, sw, vi: viMessages, ja, zh };
test.each(Object.entries(directoryCatalogs))(
  '%s translates automatic options and preserves original names',
  (locale, messages) => {
    rtlRender(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <DRepsTable />
      </NextIntlClientProvider>,
    );
    const option = row('drep_always_no_confidence');
    const optionLink = within(option).getByRole('link');
    expect(optionLink).toHaveTextContent(messages.directory.list.noConfidence);
    expect(optionLink).not.toHaveAttribute('lang');
    expect(optionLink).not.toHaveAttribute('translate', 'no');
    const named = row(mockDReps.data[2].view);
    const original = within(named).getByRole('link', { name: 'YUTA' });
    expect(original).toHaveAttribute('translate', 'no');
    expect(original).toHaveAttribute('lang', '');
    const unnamed = within(row(mockDReps.data[1].view)).getByRole('link');
    expect(unnamed).toHaveTextContent(messages.directory.list.noName);
    expect(unnamed).not.toHaveAttribute('lang');
  },
);

describe('Into a profile and back (#298)', () => {
  const yuta = mockDReps.data[2].view;
  const listUrl = '/en/dreps/list?s=yuta&on_chain=active&page=2';
  const storageKey = '1694.directoryReturn';
  const nameLink = () => within(row(yuta)).getByRole('link', { name: 'YUTA' });
  let scrollTo: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', listUrl);
    Object.defineProperty(window, 'scrollY', {
      value: 720,
      configurable: true,
    });
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    queryResult.loading = false;
    return () => {
      scrollTo.mockRestore();
      queryResult.loading = false;
    };
  });

  test('opening a profile records the list address and the opened DRep; a new-tab click records nothing', () => {
    render(<DRepsTable />);
    fireEvent.click(nameLink(), { ctrlKey: true });
    expect(sessionStorage.getItem(storageKey)).toBeNull();

    fireEvent.click(nameLink());
    expect(JSON.parse(sessionStorage.getItem(storageKey)!)).toEqual({
      search: '?s=yuta&on_chain=active&page=2',
      drepId: yuta,
      scrollY: 720,
    });
    expect(localStorage.getItem(storageKey)).toBeNull();
  });

  test('returning with Back restores the scroll position and focuses the opened row’s name link', () => {
    const first = render(<DRepsTable />);
    fireEvent.click(nameLink());
    first.unmount();
    expect(scrollTo).not.toHaveBeenCalled();

    render(<DRepsTable />);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 720,
      behavior: 'instant',
    });
    expect(nameLink()).toHaveFocus();
  });

  test('the position waits for the rows, then applies once', () => {
    history.replaceState(
      { __1694DirectoryReturn: { drepId: yuta, scrollY: 720 } },
      '',
    );
    queryResult.loading = true;
    const view = render(<DRepsTable />);
    expect(scrollTo).not.toHaveBeenCalled();

    queryResult.loading = false;
    view.rerender(<DRepsTable />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(nameLink()).toHaveFocus();

    nameLink().blur();
    view.rerender(<DRepsTable page={1} />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(document.body).toHaveFocus();
  });

  test('a DRep no longer in the result restores the scroll position only', () => {
    history.replaceState(
      { __1694DirectoryReturn: { drepId: 'drep1gone', scrollY: 480 } },
      '',
    );
    render(<DRepsTable />);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 480,
      behavior: 'instant',
    });
    expect(document.body).toHaveFocus();
  });

  test('the off-page delegation’s profile link records the position too, and takes focus on return', () => {
    const offPage = 'drep1offpage00000000000000000000000000000000000000000';
    delegateTo(offPage, 'cd'.repeat(28));
    const profileLink = () =>
      screen.getByRole('link', { name: 'Open their profile' });
    const first = render(<DRepsTable />);
    fireEvent.click(profileLink());
    expect(JSON.parse(sessionStorage.getItem(storageKey)!)).toMatchObject({
      drepId: offPage,
      scrollY: 720,
    });
    first.unmount();

    render(<DRepsTable />);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 720,
      behavior: 'instant',
    });
    expect(profileLink()).toHaveFocus();
  });

  test('a fresh visit with a recorded list in session storage applies nothing', () => {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        search: '?s=yuta&on_chain=active&page=2',
        drepId: yuta,
        scrollY: 720,
      }),
    );
    render(<DRepsTable />);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.body).toHaveFocus();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });
});

test('confirmed ranked rows render while the public fallback is loading', () => {
  const rankedPage = {
    currentPage: 1,
    totalPages: 1,
    totalItems: 1,
    data: [{ view: 'ranked', given_name: 'Ranked DRep' }],
  };
  matchState.value = {
    ranked: { data: rankedPage, order: 'asc' },
    data: rankedPage,
    showColumn: true,
    canSort: true,
    loading: false,
    failed: false,
    prompt: null,
    retry: vi.fn(),
  };
  queryResult.loading = true;
  try {
    render(<DRepsTable />);
    expect(row('ranked')).toHaveTextContent('Ranked DRep');
    expect(
      within(screen.getByRole('table')).getByRole('columnheader', {
        name: /match/i,
      }),
    ).toHaveAttribute('aria-sort', 'ascending');
  } finally {
    queryResult.loading = false;
  }
});

test('adds one chip beside a name and replaces only the ordinary missing-name fallback', () => {
  const named = mockDReps.data[2].view;
  const unnamed = mockDReps.data[1].view;
  handles.lookup.mockImplementation((id) => {
    if (id === named) return 'named@drep';
    if (id === unnamed) return 'unnamed@drep';
  });
  render(<DRepsTable />);
  for (const [id, label] of [
    [named, '$named@drep'],
    [unnamed, '$unnamed@drep'],
  ]) {
    const scope = within(row(id));
    const chip = scope.getByTitle(label);
    expect(chip.closest('a,button')).toBeNull();
    expect(scope.getAllByTitle(label)).toHaveLength(1);
    expect(scope.getByRole('button', { name: /Copy DRep ID/ })).toBeVisible();
    expect(scope.getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining(id),
    );
  }
  expect(within(row(named)).getByText('YUTA')).toBeVisible();
  expect(within(row(unnamed)).getByText('No name provided')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  expect(
    handles.lookup.mock.calls.some(([id]) => id === mockDReps.data[0].view),
  ).toBe(false);
});
