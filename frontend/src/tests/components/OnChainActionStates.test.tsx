import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { act, fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { OnChainActionList } from '@/components/governance/OnChainActionList';
import { ActionListPending } from '@/components/governance/ActionListPending';
import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { parseActionListParams } from '@/lib/governanceActionParams';
import type {
  ActionRead,
  GovernanceActionsPage,
} from '@/services/requests/governanceActions.contract';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
const navigation = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams('q=Amaru&status=enacted&page=2'),
  usePathname: () => '/en/cardano-governance-actions',
}));
const empty: GovernanceActionsPage = {
  data: [],
  totalItems: 0,
  totalPages: 0,
  currentPage: 1,
  itemsPerPage: 10,
  epoch: 670,
  chainEpoch: 673,
  stale: false,
  updatedAt: '2020-01-01T00:00:00Z',
};
function view(
  result: ActionRead<GovernanceActionsPage> = { kind: 'ok', data: empty },
  query = '',
  dropped: string[] = [],
) {
  return renderUi(
    <OnChainActionList
      state={parseActionListParams({ q: query }).state}
      result={result}
      dropped={dropped}
    />,
  );
}
test('the same search and filter controls stay mounted when streamed results arrive', async () => {
  const { promise, resolve } =
    Promise.withResolvers<ActionRead<GovernanceActionsPage>>();
  await act(async () => {
    renderUi(
      <OnChainActionList
        state={parseActionListParams({ q: 'Amaru', status: 'enacted' }).state}
        result={promise}
      />,
    );
  });
  const search = screen.getByRole('searchbox');
  const filters = screen.getAllByRole('combobox');
  expect(search).toHaveValue('Amaru');
  expect(filters).toHaveLength(3);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading governance actions…',
  );
  search.focus();
  await act(async () => resolve({ kind: 'ok', data: empty }));
  expect(
    screen.getByRole('heading', { name: 'No governance actions match' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('searchbox')).toBe(search);
  const mounted = screen.getAllByRole('combobox');
  expect(mounted).toHaveLength(filters.length);
  filters.forEach((filter, index) => expect(mounted[index]).toBe(filter));
  expect(search).toHaveFocus();
});

test('empty has an h2, a sentence and no CTA; no-match has Clear filters', () => {
  const { unmount } = view();
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'No governance actions yet',
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'No governance action has been submitted on this network. When one is, it appears here within one epoch.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Clear filters' }),
  ).not.toBeInTheDocument();
  unmount();
  view({ kind: 'ok', data: empty }, 'xyz');
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'No governance actions match',
    }),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Clear filters' }).at(-1)!,
  );
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-actions',
    { scroll: false },
  );
});
test('failed is an alert with retry, not an empty result or fabricated count/source', () => {
  const { container } = view({ kind: 'unavailable' });
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load governance actions',
  );
  expect(container.querySelector('[data-action-source]')).toBeNull();
  expect(screen.queryByText('0 governance actions')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(navigation.refresh).toHaveBeenCalled();
});
test('a failed new search never reuses another query’s stale results', async () => {
  const { rerender } = view({ kind: 'ok', data: { ...empty, stale: true } });
  const search = screen.getByRole('searchbox');
  await act(async () => {
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <OnChainActionList
          state={parseActionListParams({ q: 'Amaru' }).state}
          result={Promise.resolve({ kind: 'unavailable' } as const)}
        />
      </NextIntlClientProvider>,
    );
  });
  expect(screen.getByRole('searchbox')).toBe(search);
  expect(screen.queryByText('Data may be stale')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load governance actions',
  );
});

test('staleness trusts only the API and survives a failed refresh until fresh success', () => {
  const state = parseActionListParams({}).state;
  const { rerender } = view({ kind: 'ok', data: { ...empty, stale: true } });
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(
    screen.getByText(
      'The list shows the last data read. Statuses may have changed since then.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(navigation.refresh).toHaveBeenCalled();
  // Keep the provider from renderUi across successive server responses.
  const wrap = (result: ActionRead<GovernanceActionsPage>) => (
    <OnChainActionList state={state} result={result} />
  );
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      {wrap({ kind: 'unavailable' })}
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toBeInTheDocument();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      {wrap({ kind: 'ok', data: { ...empty, stale: null } })}
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      {wrap({ kind: 'ok', data: empty })}
    </NextIntlClientProvider>,
  );
  expect(screen.queryByText('Data may be stale')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
});
test('dropped values are a visible warning, not silently discarded', () => {
  view({ kind: 'ok', data: empty }, '', ['status=banana']);
  expect(screen.getByText(/status=banana/)).toBeInTheDocument();
});
test('first load uses shared quiet skeletons and a polite status', () => {
  const { container } = renderUi(
    <ActionListLoading label="Loading governance actions…" />,
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading governance actions…',
  );
  expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    0,
  );
  for (const skeleton of container.querySelectorAll('[data-skeleton]'))
    expect(skeleton.className).not.toMatch(/animate-/);
});
for (const theme of ['light', 'dark'])
  for (const state of [
    'empty',
    'no-match',
    'failed',
    'stale',
    'dropped',
    'loading',
  ])
    test(`axe ${state} ${theme}`, async () => {
      document.documentElement.dataset.theme = theme;
      const { container } =
        state === 'loading'
          ? renderUi(<ActionListLoading label="Loading governance actions…" />)
          : view(
              state === 'failed'
                ? { kind: 'unavailable' }
                : { kind: 'ok', data: { ...empty, stale: state === 'stale' } },
              state === 'no-match' ? 'xyz' : '',
              state === 'dropped' ? ['status=banana'] : [],
            );
      await expectNoAxeViolations(container);
      delete document.documentElement.dataset.theme;
    });

test('loading leaves the toolbar enabled and never invents a count', () => {
  const { container } = renderUi(
    <OnChainActionList
      state={parseActionListParams({}).state}
      result={{ kind: 'unavailable' }}
      loading
    />,
  );
  expect(screen.getByRole('searchbox')).toBeEnabled();
  expect(
    screen
      .getAllByRole('combobox')
      .every((control) => !control.hasAttribute('disabled')),
  ).toBe(true);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading governance actions…',
  );
  expect(container.querySelector('[data-action-source]')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

const firstAction = {
  id: 'first',
  txHash: 'ab'.repeat(32),
  certIndex: 0,
  title: 'First page action',
  type: 'info' as const,
  status: 'enacted' as const,
  statusEpoch: 670,
  statusDate: null,
  expirationEpoch: null,
  expirationDate: null,
  submissionEpoch: 669,
  submissionDate: null,
  withdrawalTotalLovelace: null,
  group: null,
  cycle: null,
  isMandate: null,
};

test('detail links announce ordinary activation only and reset on history restore', () => {
  const { container } = view({
    kind: 'ok',
    data: { ...empty, data: [firstAction] },
  });
  const link = container.querySelector<HTMLAnchorElement>('table tbody a')!;
  const status = container.querySelector('[data-action-detail-status]');
  expect(status).toHaveAttribute('role', 'status');
  expect(link).toHaveAttribute('href', '/en/cardano-governance-actions/first');
  link.focus();
  // Cancel the real document load after React handles the event in jsdom.
  const activate = (options = {}) => {
    document.addEventListener('click', (event) => event.preventDefault(), {
      once: true,
    });
    fireEvent.click(link, options);
  };
  activate({ ctrlKey: true });
  expect(status).not.toHaveTextContent('Loading the governance action');
  activate();
  expect(status).toHaveTextContent('Loading the governance action…');
  expect(link).toHaveFocus();
  fireEvent(window, new Event('pageshow'));
  expect(status).not.toHaveTextContent('Loading the governance action');
  activate();
  expect(status).toHaveTextContent('Loading the governance action…');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(status).not.toHaveTextContent('Loading the governance action');
});

test('pagination keeps old rows while pending then focuses the first new action', async () => {
  let finish!: () => void;
  navigation.push.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const data = { ...empty, data: [firstAction], totalItems: 11, totalPages: 2 };
  const { container, rerender } = view({ kind: 'ok', data });
  fireEvent.click(screen.getByRole('link', { name: 'Next' }));
  await screen.findByText('Loading page 2…');
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme;
    await expectNoAxeViolations(container);
  }
  delete document.documentElement.dataset.theme;
  expect(screen.getByRole('table')).toHaveTextContent('First page action');
  const next = {
    ...data,
    currentPage: 2,
    data: [{ ...firstAction, id: 'second', title: 'Second page action' }],
  };
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <OnChainActionList
        state={parseActionListParams({ page: '2' }).state}
        result={{ kind: 'ok', data: next }}
      />
    </NextIntlClientProvider>,
  );
  expect(container.querySelector('ul li a')).toHaveFocus();
  expect(screen.getByRole('table')).not.toHaveTextContent('First page action');
  await act(async () => finish());
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'new query' },
  });
  fireEvent.click(screen.getByRole('link', { name: 'Previous' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-actions?q=new+query',
    { scroll: false },
  );
});

test('initial loading preserves filters from the direct address', () => {
  renderUi(<ActionListPending />);
  expect(screen.getByRole('searchbox')).toHaveValue('Amaru');
  expect(screen.getByRole('combobox', { name: /Status/ })).toHaveTextContent(
    'Enacted',
  );
});

test('an out-of-range empty page does not move focus to the pager', () => {
  const data = { ...empty, data: [], totalItems: 11, totalPages: 2 };
  const { container, rerender } = view({ kind: 'ok', data });
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <OnChainActionList
        state={parseActionListParams({ page: '3' }).state}
        result={{ kind: 'ok', data: { ...data, currentPage: 3 } }}
      />
    </NextIntlClientProvider>,
  );
  expect(container.contains(document.activeElement)).toBe(false);
});

test('tracking keys are removed from the address without a filter warning', () => {
  window.history.replaceState(
    null,
    '',
    '/en/cardano-governance-actions?status=voting&utm_source=x#top',
  );
  const replace = vi.spyOn(window.history, 'replaceState');
  renderUi(
    <OnChainActionList
      state={parseActionListParams({ status: 'voting' }).state}
      result={{ kind: 'ok', data: empty }}
    />,
  );
  expect(replace).toHaveBeenLastCalledWith(
    window.history.state,
    '',
    '/en/cardano-governance-actions?status=voting#top',
  );
  expect(screen.queryByText(/Some filters were removed/)).toBeNull();
  replace.mockRestore();
  window.history.replaceState(null, '', '/');
});
