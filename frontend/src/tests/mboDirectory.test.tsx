import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MboDirectory } from '@/components/mbos/MboDirectory';
import { mboGroupsSchema } from '@/lib/mboGroups';
import catalogue from '../../../backend/src/funding-groups/data/catalogue-v2.json';
import { renderUi, expectNoAxeViolations } from './components/ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@/components/molecules/DirectoryToolbar', () => ({
  default: () => null,
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/useMboUrl', async () => {
  const { useState } = await import('react');
  return {
    useMboUrl: () => {
      const [state, set] = useState<{
        q: string;
        kind?: 'mbo' | 'dao' | 'group';
        role?: 'recipient' | 'administrator' | 'both';
      }>({ q: '' });
      return {
        state,
        dropped: [],
        write: (changes: Partial<typeof state>) =>
          set((s) => ({ ...s, ...changes })),
      };
    },
  };
});
const entries = catalogue.groups.map((g) => ({
  ...g,
  cycles: [],
  defaultCycle: null,
  fundingSummary:
    g.slug === 'pragma'
      ? {
          state: 'not-applicable',
          model: 'not-applicable',
          label: 'Not applicable',
          reason: g.fundingModelReason,
        }
      : {
          state: 'unavailable',
          model: g.fundingModel,
          label: 'Current cycle unavailable',
          reason: 'Dates not confirmed.',
          historical: null,
        },
}));
const groups = mboGroupsSchema.parse({
  total: entries.length,
  count: entries.length,
  entries,
});

test('directory has an ordered semantic card list, evidence and no PRAGMA figures', async () => {
  const { container } = renderUi(<MboDirectory groups={groups} />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'MBOs & Groups' }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { level: 2, name: 'Results' }),
  ).toBeInTheDocument();
  const list = screen.getByRole('list', { name: 'Results' });
  expect(
    within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent),
  ).toEqual([
    'AlphaGrowth',
    'Amaru',
    'Cardano Builder DAO',
    'Intersect',
    'PRAGMA',
  ]);
  const pragma = screen.getByRole('article', { name: 'PRAGMA' });
  expect(within(pragma).getByText('Not applicable')).toBeVisible();
  expect(pragma.querySelector('figure')).toBeNull();
  expect(within(pragma).queryByText(/0 ada/)).toBeNull();
  expect(
    within(pragma).getByRole('link', { name: /Related project: Amaru/ }),
  ).toHaveAttribute('href', '/cardano-mbos-groups/amaru');
  expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent(
    'Kind',
  );
  expect(
    screen.getByRole('combobox', { name: 'Funding role' }),
  ).toHaveTextContent('Funding role');
  expect(screen.getByLabelText('Search names')).toBeVisible();
  await expectNoAxeViolations(container);
});

test('clear search preserves the kind, Reset clears all, settled status does not steal focus', async () => {
  renderUi(<MboDirectory groups={groups} />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Kind' }));
  fireEvent.click(
    await screen.findByRole('option', { name: 'Member-based organisations' }),
  );
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'Results' })).toHaveTextContent(
      '2 entries',
    ),
  );
  const input = screen.getByLabelText('Search names');
  input.focus();
  fireEvent.input(input, { target: { value: 'PRAGMA' } });
  expect(screen.getByRole('status', { name: 'Results' })).toHaveTextContent(
    '2 entries',
  );
  await waitFor(() =>
    expect(screen.getByRole('status', { name: 'Results' })).toHaveTextContent(
      '1 entry',
    ),
  );
  expect(input).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent(
    'Member-based organisations',
  );
  expect(input).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('combobox', { name: 'Kind' })).toHaveTextContent(
    'All kinds',
  );
  expect(screen.getByRole('list', { name: 'Results' }).children).toHaveLength(
    5,
  );
});

test.each([
  ['Member-based organisations', ['Intersect', 'PRAGMA']],
  ['DAOs', ['Cardano Builder DAO']],
  ['Groups', ['AlphaGrowth', 'Amaru']],
])('Kind %s shows only the matching cards', async (choice, names) => {
  renderUi(<MboDirectory groups={groups} />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Kind' }));
  fireEvent.click(await screen.findByRole('option', { name: choice }));
  expect(
    within(screen.getByRole('list', { name: 'Results' }))
      .getAllByRole('heading', { level: 3 })
      .map((node) => node.textContent),
  ).toEqual(names);
});

test.each([
  ['Recipient', ['AlphaGrowth', 'Amaru']],
  ['Administrator', ['AlphaGrowth', 'Cardano Builder DAO', 'Intersect']],
  ['Both', ['AlphaGrowth']],
])(
  'Funding role %s includes confirmed combined roles, not unverified ones',
  async (choice, names) => {
    const sample = groups.map((group) =>
      group.slug === 'alphagrowth' || group.slug === 'amaru'
        ? {
            ...group,
            fundingRoles: {
              ...group.fundingRoles,
              recipient: { status: 'confirmed' as const },
            },
          }
        : group,
    );
    renderUi(<MboDirectory groups={sample} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Funding role' }));
    fireEvent.click(await screen.findByRole('option', { name: choice }));
    expect(
      within(screen.getByRole('list', { name: 'Results' }))
        .getAllByRole('heading', { level: 3 })
        .map((node) => node.textContent),
    ).toEqual(names);
  },
);

test('a search with no match shows the empty state without an empty results list', () => {
  renderUi(<MboDirectory groups={groups} />);
  fireEvent.input(screen.getByLabelText('Search names'), {
    target: { value: 'no such group' },
  });
  expect(
    screen.getByRole('heading', { level: 3, name: 'No matching groups' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Results' })).toBeNull();
  expect(screen.getByText('No results for “no such group”.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByRole('searchbox', { name: 'Search names' })).toHaveFocus();
  expect(screen.getByRole('list', { name: 'Results' }).children).toHaveLength(
    5,
  );
});

test('loading retains the heading and controls with decorative placeholders, not an error', () => {
  const { container } = renderUi(<MboDirectory loading />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('searchbox', { name: 'Search names' })).toBeVisible();
  expect(screen.getAllByRole('combobox')).toHaveLength(2);
  expect(screen.getByRole('status')).toHaveTextContent('Loading groups…');
  expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    1,
  );
  expect(
    screen.queryByText('Could not load MBOs & Groups'),
  ).not.toBeInTheDocument();
});

test('only the card whose figures failed shows the explicit failure copy', () => {
  const sample = groups.map((group) =>
    group.slug === 'intersect' && group.fundingSummary?.state === 'unavailable'
      ? {
          ...group,
          fundingSummary: { ...group.fundingSummary, retryable: true as const },
        }
      : group,
  );
  renderUi(<MboDirectory groups={sample} />);
  expect(
    within(screen.getByRole('article', { name: 'Intersect' })).getByText(
      'Funding figures unavailable',
    ),
  ).toBeVisible();
  expect(screen.getAllByText('Funding figures unavailable')).toHaveLength(1);
  expect(screen.getByRole('article', { name: 'PRAGMA' })).toHaveTextContent(
    'Not applicable',
  );
});

test('a failed figure read keeps the combined-role explanation instead of a figure placeholder', () => {
  const sample = groups.map((group) =>
    group.slug === 'alphagrowth' &&
    group.fundingSummary?.state === 'unavailable'
      ? {
          ...group,
          fundingRoles: {
            ...group.fundingRoles,
            recipient: { status: 'confirmed' as const },
          },
          fundingSummary: { ...group.fundingSummary, retryable: true as const },
        }
      : group,
  );
  renderUi(<MboDirectory groups={sample} />);
  const card = screen.getByRole('article', { name: 'AlphaGrowth' });
  expect(card).toHaveTextContent('Own-project and administered funding');
  expect(card).not.toHaveTextContent('Funding figures unavailable');
});
