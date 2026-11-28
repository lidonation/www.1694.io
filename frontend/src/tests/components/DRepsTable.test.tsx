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
import DRepsTable from '@/components/molecules/DRepsTable';
import {
  drepInitials,
  drepListName,
  drepMediaUrl,
  shortenDRepId,
} from '@/lib/drepListIdentity';
import { expectNoAxeViolations } from './ui/helpers';
import { parseDirectoryState } from '@/lib/directory';

const render = (element: React.ReactNode) =>
  rtlRender(element, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale="en" messages={en}>
        {children}
      </NextIntlClientProvider>
    ),
  });

const queryResult = vi.hoisted(() => ({ loading: false, error: false }));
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
    },
  ],
  currentPage: 1,
  totalPages: 1,
  totalItems: 3,
};

vi.mock('@/hooks/useGetDRepsQuery', () => ({
  useGetDRepsQuery: () => ({
    DReps: mockDReps,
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

  test('no 0% suffix when live stake matches voting power; real change shown', () => {
    render(<DRepsTable />);
    expect(screen.queryByText(/^0%$/)).not.toBeInTheDocument();
    const named = row(
      'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
    );
    expect(named.textContent).not.toMatch(/%/);
    const changed = row(
      'drep1ytfwpmt2fvdnyvlswyjyggpf8unnamedexample0000000000',
    );
    expect(within(changed).getByText('+10%')).toBeInTheDocument();
  });
});

test('rows expose locale-prefixed profile links and the same response count', () => {
  render(<DRepsTable resultCountState={parseDirectoryState({})} />);
  expect(
    within(screen.getByRole('table')).getByText('YUTA').closest('a'),
  ).toHaveAttribute(
    'href',
    '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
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

test('the four numeric headings sort the API and URL, preserving filters and resetting page', () => {
  navigation.params = 's=ada&on_chain=inactive&page=3';
  const { rerender } = render(<DRepsTable sort="voting_power" order="desc" />);
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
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
  rerender(<DRepsTable sort="voting_power" order="asc" />);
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
    name: '₳ 131,769,490.12',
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
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(navigation.replace).toHaveBeenCalledWith(
      '/en/dreps/list?s=ada&sort=votes&order=asc&page=2',
      { scroll: false },
    );
    expect(document.activeElement).not.toBe(
      document.getElementById('directory-result-count'),
    );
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
  const { rerender } = render(<DRepsTable />);
  expect(screen.getByLabelText('Loading DReps')).toBeInTheDocument();
  queryResult.loading = false;
  mockDReps.data = [];
  rerender(<DRepsTable />);
  expect(screen.getByText('No DReps to show for now...')).toBeInTheDocument();
  queryResult.error = true;
  rerender(<DRepsTable />);
  expect(screen.getByRole('alert')).toHaveTextContent('An error occurred');
  expect(
    screen.queryByRole('navigation', { name: 'Pagination' }),
  ).not.toBeInTheDocument();
  mockDReps.data = original;
  queryResult.error = false;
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
    ).toHaveAttribute('href', `/en/dreps/${drep.view}`);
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
