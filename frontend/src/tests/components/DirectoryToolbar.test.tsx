import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import DirectoryToolbar from '@/components/molecules/DirectoryToolbar';
import messages from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';

const navigation = vi.hoisted(() => ({ params: '', replace: vi.fn() }));
const getDRepsTotal = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(navigation.params),
  usePathname: () => '/en/dreps/list',
  useRouter: () => ({ replace: navigation.replace }),
}));
vi.mock('@/services/requests/getDreps', () => ({ getDRepsTotal }));

const path = '/en/dreps/list';
const keepScroll = { scroll: false };

const client = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

function toolbar(queryClient: QueryClient) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <DirectoryToolbar />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}

function renderToolbar(params = '') {
  navigation.params = params;
  return render(toolbar(client()));
}

const wait = (ms: number) =>
  act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const row = () =>
  within(
    document.querySelector('[data-directory-filters="row"]') as HTMLElement,
  );
const compact = () =>
  within(
    document.querySelector('[data-directory-filters="compact"]') as HTMLElement,
  );

function choose(name: string, option: string) {
  const trigger = screen.getByRole('combobox', { name });
  trigger.focus();
  act(() => {
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  });
  act(() => {
    fireEvent.click(screen.getByRole('option', { name: option }));
  });
}

async function openSheet() {
  const trigger = compact().getByRole('button', { name: /^Filters/ });
  act(() => trigger.focus());
  act(() => {
    fireEvent.click(trigger);
  });
  await wait(30);
  return within(screen.getByRole('dialog', { name: 'Filters' }));
}

beforeEach(() => {
  navigation.replace.mockClear();
  getDRepsTotal.mockReset();
  getDRepsTotal.mockResolvedValue(37);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('search', () => {
  test('is a labelled field that says what can be searched', () => {
    renderToolbar();
    expect(
      screen.getByRole('searchbox', {
        name: 'Search DReps by name, ID or ADA Handle',
      }),
    ).toHaveAttribute('placeholder', 'Name, DRep ID or $handle');
  });

  test('handle input writes nothing per key, then resolves once on Enter', async () => {
    renderToolbar();
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '$hop' } });
    fireEvent.change(input, { target: { value: '$hopper' } });
    await wait(400);
    expect(navigation.replace).not.toHaveBeenCalled();
    fireEvent.submit(input.closest('form')!);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=%24hopper&page=1`,
      keepScroll,
    );
  });

  test('handle input resolves once on blur', async () => {
    renderToolbar();
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: '$hopper' } });
    await wait(400);
    expect(navigation.replace).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=%24hopper&page=1`,
      keepScroll,
    );
  });

  test('typing sets s and page 1 once, after the pause', async () => {
    renderToolbar('page=3&on_chain=active');
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'ad' } });
    fireEvent.change(input, { target: { value: 'ada' } });
    expect(navigation.replace).not.toHaveBeenCalled();
    await wait(350);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?page=1&on_chain=active&s=ada`,
      keepScroll,
    );
  });

  test('keeps a slowly typed draft across pending navigation rerenders', async () => {
    renderToolbar();
    const input = screen.getByRole('searchbox');
    for (const value of ['l', 'li', 'lid', 'lido']) {
      fireEvent.change(input, { target: { value } });
      await wait(350);
      expect(input).toHaveValue(value);
    }
  });

  test('the clear button shows with a query, empties it and removes s at once', () => {
    renderToolbar('s=ada&page=2');
    expect(screen.getByRole('searchbox')).toHaveValue('ada');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?page=1`,
      keepScroll,
    );
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  test('has no clear button without a query', () => {
    renderToolbar();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  test('with ADA Handles switched off, $ input is ordinary debounced text', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
    renderToolbar();
    const input = screen.getByRole('searchbox', { name: 'Search DReps' });
    expect(input).toHaveAttribute('placeholder', 'Search by name or DRep ID');
    fireEvent.change(input, { target: { value: '$hopper' } });
    await wait(350);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=%24hopper&page=1`,
      keepScroll,
    );
  });
});

describe('filter row', () => {
  test.each([
    ['Status', 'Inactive', 'on_chain=inactive'],
    ['Status', 'Active', 'on_chain=active'],
    ['Profile', 'Claimed', 'campaign=claimed'],
    ['Profile', 'Unclaimed', 'campaign=unclaimed'],
    ['Type', 'Script-based', 'type=has_script'],
  ])(
    '%s: %s sets %s, shows it in the label, and Any clears it',
    (name, option, param) => {
      const first = renderToolbar('s=ada&page=3');
      expect(screen.getByRole('combobox', { name })).toHaveTextContent(
        `${name}: Any`,
      );
      choose(name, option);
      expect(navigation.replace).toHaveBeenLastCalledWith(
        `${path}?s=ada&page=1&${param}`,
        keepScroll,
      );
      first.unmount();

      renderToolbar(`s=ada&page=3&${param}`);
      expect(screen.getByRole('combobox', { name })).toHaveTextContent(
        `${name}: ${option}`,
      );
      choose(name, 'Any');
      expect(navigation.replace).toHaveBeenLastCalledWith(
        `${path}?s=ada&page=1`,
        keepScroll,
      );
    },
  );

  test('offers no Profile filter and ignores a campaign in the URL without a search', async () => {
    renderToolbar('page=3&campaign=claimed');
    expect(row().queryByRole('combobox', { name: 'Profile' })).toBeNull();
    expect(
      compact().queryByRole('button', { name: /^Remove filter/ }),
    ).toBeNull();
    const sheet = await openSheet();
    expect(sheet.queryByRole('radiogroup', { name: 'Profile' })).toBeNull();
  });

  test('the checkbox sets and clears include_retired', () => {
    const first = renderToolbar('page=3');
    const box = row().getByRole('checkbox', { name: 'Include retired DReps' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(navigation.replace).toHaveBeenLastCalledWith(
      `${path}?page=1&include_retired=true`,
      keepScroll,
    );
    first.unmount();

    renderToolbar('include_retired=true');
    const checked = row().getByRole('checkbox', {
      name: 'Include retired DReps',
    });
    expect(checked).toBeChecked();
    fireEvent.click(checked);
    expect(navigation.replace).toHaveBeenLastCalledWith(
      `${path}?page=1`,
      keepScroll,
    );
  });

  test.each(['', 'page=2', 'sort=votes&order=asc&page=2'])(
    'has no Clear filters for "%s"',
    (params) => {
      renderToolbar(params);
      expect(
        screen.queryByRole('button', { name: 'Clear filters' }),
      ).toBeNull();
    },
  );

  test.each(['s=ada', 'type=has_script', 'include_retired=true'])(
    'has Clear filters for "%s"',
    (params) => {
      renderToolbar(params);
      expect(
        row().getByRole('button', { name: 'Clear filters' }),
      ).toBeInTheDocument();
      expect(
        compact().getByRole('button', { name: 'Clear filters' }),
      ).toBeInTheDocument();
    },
  );

  test('Clear filters removes the search and every filter in one URL change and keeps the sort', () => {
    renderToolbar(
      's=ada&page=3&on_chain=active&campaign=claimed&type=has_script&include_retired=true&sort=votes&order=asc',
    );
    fireEvent.click(row().getByRole('button', { name: 'Clear filters' }));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?page=1&sort=votes&order=asc`,
      keepScroll,
    );
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  test('a pending search is dropped when the filters are cleared', async () => {
    renderToolbar('on_chain=active');
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'ada' },
    });
    fireEvent.click(row().getByRole('button', { name: 'Clear filters' }));
    await wait(350);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?page=1`,
      keepScroll,
    );
  });
});

describe('sort', () => {
  test('shows voting power, high to low, without parameters in the URL', () => {
    renderToolbar();
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveTextContent(
      /^Voting power, high to low$/,
    );
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  test.each([
    ['Voting power, high to low', 'voting_power', 'desc'],
    ['Voting power, low to high', 'voting_power', 'asc'],
    ['Live stake, high to low', 'live_stake', 'desc'],
    ['Live stake, low to high', 'live_stake', 'asc'],
    ['Delegators, most first', 'delegators', 'desc'],
    ['Delegators, fewest first', 'delegators', 'asc'],
    ['Votes, most first', 'votes', 'desc'],
    ['Votes, fewest first', 'votes', 'asc'],
  ])('"%s" sets sort=%s and order=%s on page 1', (label, sort, order) => {
    // Start from another option so choosing the default is also a change.
    const start = sort === 'votes' ? 'live_stake' : 'votes';
    renderToolbar(`s=ada&page=3&sort=${start}&order=${order}`);
    choose('Sort by', label);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=ada&page=1&sort=${sort}&order=${order}`,
      keepScroll,
    );
  });

  test('offers voting power and both live stake orders without a search', () => {
    renderToolbar('sort=delegators&order=asc');
    const trigger = screen.getByRole('combobox', { name: 'Sort by' });
    expect(trigger).toHaveTextContent(/^Voting power, high to low$/);
    trigger.focus();
    act(() => {
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    });
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual([
      'Voting power, high to low',
      'Live stake, high to low',
      'Live stake, low to high',
    ]);
  });

  test('offers exactly the eight named options with the current one selected', () => {
    renderToolbar('s=ada&sort=delegators&order=asc');
    const trigger = screen.getByRole('combobox', { name: 'Sort by' });
    expect(trigger).toHaveTextContent('Delegators, fewest first');
    trigger.focus();
    act(() => {
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    });
    expect(screen.getAllByRole('option')).toHaveLength(8);
    expect(
      screen.getByRole('option', { name: 'Delegators, fewest first' }),
    ).toHaveAttribute('aria-selected', 'true');
  });
});

describe('filters below 1024 px', () => {
  test.each([
    ['', 'Filters'],
    ['s=ada&sort=votes&order=asc', 'Filters'],
    ['on_chain=inactive', 'Filters · 1'],
    ['on_chain=inactive&include_retired=true', 'Filters · 2'],
    [
      's=ada&on_chain=active&campaign=claimed&type=has_script&include_retired=true',
      'Filters · 4',
    ],
  ])('the Filters button for "%s" reads "%s"', (params, name) => {
    renderToolbar(params);
    expect(compact().getByRole('button', { name })).toBeInTheDocument();
  });

  test('the sheet holds three radio groups and a checkbox set from the URL', async () => {
    renderToolbar('s=ada&on_chain=inactive&include_retired=true');
    const sheet = await openSheet();
    for (const [group, options, checked] of [
      ['Status', ['Any', 'Active', 'Inactive'], 'Inactive'],
      ['Profile', ['Any', 'Claimed', 'Unclaimed'], 'Any'],
      ['Type', ['Any', 'Script-based'], 'Any'],
    ] as const) {
      const radios = within(sheet.getByRole('radiogroup', { name: group }));
      expect(
        radios.getAllByRole('radio').map((radio) => radio.textContent),
      ).toHaveLength(options.length);
      for (const option of options) {
        const radio = radios.getByRole('radio', { name: option });
        if (option === checked) expect(radio).toBeChecked();
        else expect(radio).not.toBeChecked();
      }
    }
    expect(
      sheet.getByRole('checkbox', { name: 'Include retired DReps' }),
    ).toBeChecked();
  });

  test('choices change nothing until the main button, which shows the total for them', async () => {
    renderToolbar('s=ada&page=3&on_chain=active&sort=votes&order=asc');
    const sheet = await openSheet();
    await waitFor(() =>
      expect(
        sheet.getByRole('button', { name: 'Show 37 DReps' }),
      ).toBeInTheDocument(),
    );
    expect(getDRepsTotal).toHaveBeenLastCalledWith({
      query: 'ada',
      onChainStatus: 'active',
      campaignStatus: undefined,
      type: undefined,
      includeRetired: undefined,
    });

    getDRepsTotal.mockResolvedValue(1);
    fireEvent.click(
      within(sheet.getByRole('radiogroup', { name: 'Status' })).getByRole(
        'radio',
        { name: 'Inactive' },
      ),
    );
    fireEvent.click(
      sheet.getByRole('checkbox', { name: 'Include retired DReps' }),
    );
    await waitFor(() =>
      expect(
        sheet.getByRole('button', { name: 'Show 1 DRep' }),
      ).toBeInTheDocument(),
    );
    expect(getDRepsTotal).toHaveBeenLastCalledWith({
      query: 'ada',
      onChainStatus: 'inactive',
      campaignStatus: undefined,
      type: undefined,
      includeRetired: 'true',
    });
    expect(navigation.replace).not.toHaveBeenCalled();

    act(() => {
      fireEvent.click(sheet.getByRole('button', { name: 'Show 1 DRep' }));
    });
    await wait(30);
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=ada&page=1&on_chain=inactive&sort=votes&order=asc&include_retired=true`,
      keepScroll,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('closing the sheet discards the choices', async () => {
    renderToolbar('s=ada&on_chain=active');
    let sheet = await openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Inactive' }));
    fireEvent.click(sheet.getByRole('radio', { name: 'Claimed' }));
    act(() => {
      fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
    });
    await wait(30);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigation.replace).not.toHaveBeenCalled();

    sheet = await openSheet();
    expect(sheet.getByRole('radio', { name: 'Active' })).toBeChecked();
    expect(sheet.getByRole('radio', { name: 'Claimed' })).not.toBeChecked();
  });

  test('Escape closes the sheet, changes nothing and returns focus to the Filters button', async () => {
    renderToolbar();
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Inactive' }));
    act(() => {
      fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    });
    await wait(30);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(compact().getByRole('button', { name: 'Filters' })).toHaveFocus();
  });

  test('the main button still applies when the total cannot be loaded', async () => {
    getDRepsTotal.mockRejectedValue(new Error('offline'));
    renderToolbar();
    const sheet = await openSheet();
    fireEvent.click(sheet.getByRole('radio', { name: 'Script-based' }));
    await wait(30);
    act(() => {
      fireEvent.click(sheet.getByRole('button', { name: 'Show DReps' }));
    });
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?type=has_script&page=1`,
      keepScroll,
    );
  });

  test('applied filters are removable chips, one URL change each', () => {
    renderToolbar(
      's=ada&page=2&on_chain=inactive&campaign=unclaimed&type=has_script&include_retired=true',
    );
    const chips = compact().getAllByRole('button', { name: /^Remove filter/ });
    expect(chips.map((chip) => chip.textContent)).toEqual([
      'Status: Inactive',
      'Profile: Unclaimed',
      'Type: Script-based',
      'Include retired DReps',
    ]);
    fireEvent.click(
      compact().getByRole('button', {
        name: 'Remove filter: Profile: Unclaimed',
      }),
    );
    expect(navigation.replace).toHaveBeenCalledTimes(1);
    expect(navigation.replace).toHaveBeenCalledWith(
      `${path}?s=ada&page=1&on_chain=inactive&type=has_script&include_retired=true`,
      keepScroll,
    );
  });

  test('has no chips without filters', () => {
    renderToolbar('s=ada&sort=votes&order=asc');
    expect(
      compact().queryByRole('button', { name: /^Remove filter/ }),
    ).toBeNull();
  });
});

test('a second change made before the URL catches up keeps the first', async () => {
  renderToolbar('page=3');
  choose('Status', 'Inactive');
  fireEvent.click(row().getByRole('checkbox'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?page=1&on_chain=inactive&include_retired=true`,
    keepScroll,
  );
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ada' } });
  await wait(350);
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?page=1&on_chain=inactive&include_retired=true&s=ada`,
    keepScroll,
  );
});

test('a change after the URL moved on builds on the URL, not on an earlier change', () => {
  navigation.params = '';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  choose('Status', 'Inactive');
  navigation.params = 'on_chain=inactive&page=1';
  view.rerender(toolbar(queryClient));
  navigation.params = '';
  view.rerender(toolbar(queryClient));
  fireEvent.click(row().getByRole('checkbox'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?include_retired=true&page=1`,
    keepScroll,
  );
});

test('search, filter and sort changes never touch device storage', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const read = vi.spyOn(Storage.prototype, 'getItem');
  renderToolbar('s=ada&page=3');
  choose('Status', 'Inactive');
  choose('Sort by', 'Votes, most first');
  expect(navigation.replace).toHaveBeenCalledTimes(2);
  expect(write).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  write.mockRestore();
  read.mockRestore();
});

test.each(['', 's=ada&on_chain=inactive&include_retired=true'])(
  'the toolbar for "%s" has no axe violations',
  async (params) => {
    const { container } = renderToolbar(params);
    await expectNoAxeViolations(container);
  },
);

test('an intermediate URL acknowledgement keeps newer choices for the next write', () => {
  navigation.params = 's=ada';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  choose('Status', 'Inactive');
  fireEvent.click(row().getByRole('checkbox'));
  navigation.params = 's=ada&on_chain=inactive&page=1';
  view.rerender(toolbar(queryClient));
  choose('Profile', 'Claimed');
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?s=ada&on_chain=inactive&page=1&include_retired=true&campaign=claimed`,
    keepScroll,
  );
});

test('a checkbox can be toggled off again before the server URL catches up', () => {
  renderToolbar();
  fireEvent.click(row().getByRole('checkbox'));
  expect(row().getByRole('checkbox')).toBeChecked();
  fireEvent.click(row().getByRole('checkbox'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?page=1`,
    keepScroll,
  );
  expect(row().getByRole('checkbox')).not.toBeChecked();
});

test('an external query change discards a debounced search from the previous view', async () => {
  navigation.params = 's=old';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'draft' },
  });
  navigation.params = 's=shared';
  view.rerender(toolbar(queryClient));
  expect(screen.getByRole('searchbox')).toHaveValue('shared');
  await wait(350);
  expect(navigation.replace).not.toHaveBeenCalled();
});

test('acknowledging a search does not erase text typed after it was sent', async () => {
  navigation.params = '';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ad' } });
  await wait(350);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ada' } });
  navigation.params = 's=ad&page=1';
  view.rerender(toolbar(queryClient));
  expect(screen.getByRole('searchbox')).toHaveValue('ada');
  await wait(350);
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?s=ada&page=1`,
    keepScroll,
  );
});

test('Enter searches immediately without normalizing the draft or repeating the request', async () => {
  renderToolbar('sort=votes');
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: '  ada  ' } });
  fireEvent.submit(screen.getByRole('search'));
  expect(navigation.replace).toHaveBeenCalledWith(
    `${path}?sort=votes&s=ada&page=1`,
    keepScroll,
  );
  expect(input).toHaveValue('  ada  ');
  fireEvent.submit(screen.getByRole('search'));
  await wait(350);
  expect(navigation.replace).toHaveBeenCalledTimes(1);
});

test('waits for IME composition to finish before applying the search', async () => {
  renderToolbar();
  const input = screen.getByRole('searchbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'やま' } });
  fireEvent.submit(screen.getByRole('search'));
  await wait(350);
  expect(navigation.replace).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '山田' } });
  fireEvent.compositionEnd(input);
  await wait(350);
  expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(
    `${path}?s=${encodeURIComponent('山田')}&page=1`,
    keepScroll,
  );
});

test('a sort-only URL change during typing does not replace the draft', async () => {
  navigation.params = 's=initial';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'latest' } });
  navigation.params = 's=initial&sort=votes';
  view.rerender(toolbar(queryClient));
  expect(input).toHaveValue('latest');
  await wait(350);
  expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(
    `${path}?s=latest&sort=votes&page=1`,
    keepScroll,
  );
});

test('an older search or clear acknowledgement cannot undo the newest keystrokes', async () => {
  navigation.params = 's=initial';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'a' } });
  await wait(350);
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  fireEvent.change(input, { target: { value: 'ada' } });

  for (const params of ['s=a&page=1', 'page=1']) {
    navigation.params = params;
    view.rerender(toolbar(queryClient));
    expect(input).toHaveValue('ada');
    expect(input).toHaveFocus();
  }
  await wait(350);
  expect(navigation.replace).toHaveBeenCalledTimes(3);
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?page=1&s=ada`,
    keepScroll,
  );
});

test('a link that drops a pending search shows the search it applied', async () => {
  navigation.params = 's=old';
  const queryClient = client();
  const view = render(toolbar(queryClient));
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'new' } });
  await wait(350);
  expect(navigation.replace).toHaveBeenLastCalledWith(
    `${path}?s=new&page=1`,
    keepScroll,
  );
  // A pagination link rendered before the write lands keeps the old term.
  navigation.params = 's=old&page=2';
  view.rerender(toolbar(queryClient));
  expect(input).toHaveValue('old');
});
