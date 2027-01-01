import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { EntityDirectory } from '@/components/entities/EntityDirectory';
import type { EntitiesPage, EntityListRow } from '@/lib/entitiesResponse';
import type { EntityDirectoryState } from '@/lib/entityDirectory';
import type { AwardedTotals } from '@/lib/entityProfile';
import { expectNoAxeViolations } from '../ui/helpers';

const base: EntityListRow = {
  slug: 'sample',
  name: 'Sample',
  kind: 'company',
  status: 'unclaimed',
  logoAllowed: false,
  logo: null,
  governanceActionsCount: 3,
  actionsReceivedCount: 1,
  actionsAdministeredCount: 2,
  offChainProposalsCount: 9,
  awarded: { kind: 'not published' },
  awardedTotals: { totals: [] },
  paidTotals: { totals: [] },
  fundingSources: [],
  lastAwardDate: null,
  catalystGroup: null,
  hasCatalystProposals: false,
};
const sundae: EntityListRow = {
  ...base,
  slug: 'sundae-labs',
  name: 'Sundae Labs',
  awardedTotals: {
    totals: [
      { ticker: 'ADA', amount: '70000' },
      { ticker: 'USDM', amount: '791390.75' },
    ],
  },
  paidTotals: { totals: [{ ticker: 'USDM', amount: '791390.75' }] },
  fundingSources: ['intersect-grants', 'amaru', 'project-catalyst'],
  lastAwardDate: '2026-12-11',
};
const group: EntityListRow = {
  ...base,
  slug: 'intersect',
  name: 'Intersect',
  awarded: { kind: 'on group page', groups: ['intersect'] },
  awardedTotals: undefined,
  paidTotals: undefined,
  fundingSources: undefined,
  lastAwardDate: undefined,
};
const page = (data: EntityListRow[]): EntitiesPage => ({
  data,
  totalEntities: 173,
  totalItems: data.length,
  currentPage: 1,
  itemsPerPage: 50,
  totalPages: 1,
  readAt: '2026-12-02',
  updatedAt: null,
  epoch: null,
  chainEpoch: null,
  stale: false,
});
const change = vi.fn();
beforeEach(() => change.mockClear());
function show(
  data: EntityListRow[],
  state: Partial<EntityDirectoryState> = {},
  props = {},
) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EntityDirectory
        state={{ view: 'table', q: '', page: 1, ...state }}
        data={page(data)}
        loading={false}
        failed={false}
        onChange={change}
        retry={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );
}
const cellsOf = (name: string) =>
  within(
    within(screen.getByRole('table'))
      .getByRole('link', { name })
      .closest('tr')!,
  )
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

test('the switch offers the three views and reports a change', () => {
  show([sundae]);
  const views = within(screen.getByRole('group', { name: 'View' }));
  expect(views.getAllByRole('button').map((view) => view.textContent)).toEqual([
    'Cards',
    'Table',
    'Network',
  ]);
  expect(views.getByRole('button', { name: 'Table' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(views.getByRole('button', { name: 'Cards' }));
  expect(change).toHaveBeenCalledExactlyOnceWith({ view: undefined });
});

test('columns follow the spec, and two currencies stand on their own lines without a sum', async () => {
  const { container } = show([sundae]);
  expect(
    screen.getAllByRole('columnheader').map((header) => header.textContent),
  ).toEqual([
    'Name',
    'Kind',
    'Awarded',
    'Paid out so far',
    'Funding sources',
    'Actions received',
    'Actions administered',
    'Proposals',
    'Last award',
    'Profile',
  ]);
  const cells = cellsOf('Sundae Labs');
  expect(cells[2]).toMatch(/^₳\s?70,000\.00791,390\.75\u00a0USDM$/);
  expect(cells[3]).toBe('791,390.75\u00a0USDM');
  expect(cells.slice(5, 8)).toEqual(['1', '2', '9']);
  expect(cells[8]).toMatch(/2026/);
  expect(container).not.toHaveTextContent(/861,390/);
  await expectNoAxeViolations(container);
});

test('a missing figure reads as words and never as 0', () => {
  show([base, group]);
  const none = cellsOf('Sample');
  expect(none.slice(2, 5)).toEqual([
    'Not published',
    'Not published',
    'None on record',
  ]);
  expect(none[8]).toBe('No date');
  const onGroupPage = cellsOf('Intersect');
  expect(onGroupPage.slice(2, 5)).toEqual(Array(3).fill('On its group page'));
  expect(onGroupPage[8]).toBe('On its group page');
});

test('a row whose only source could not be read never claims that nothing exists', () => {
  const missing: AwardedTotals = { totals: [], missing: ['catalyst'] };
  const unread: EntityListRow = {
    ...base,
    awardedTotals: missing,
    paidTotals: missing,
    unavailableSources: ['project-catalyst'],
  };
  show([
    unread,
    {
      ...unread,
      slug: 'refused',
      name: 'Refused',
      awarded: {
        kind: 'zero',
        amount: '0',
        source: { kind: 'on chain', readAt: '2026-12-02' },
      },
    },
  ]);
  for (const name of ['Sample', 'Refused']) {
    const cells = cellsOf(name);
    expect(cells.slice(2, 5)).toEqual(Array(3).fill('Not read yet'));
    expect(cells[8]).toBe('Not read yet');
  }
});

test('a new order on its way is shown and announced, and the rows stay', () => {
  show([sundae], { sort: 'paid' }, { reordering: true });
  const status = screen.getByRole('status', { name: 'Entity results' });
  expect(status).toHaveTextContent(/^Loading entities…$/);
  // A live region inside a busy one may stay silent.
  expect(status.closest('[aria-busy=true]')).toBeNull();
  expect(screen.getByRole('table').closest('[aria-busy=true]')).not.toBeNull();
});

test('a partial amount names what it leaves out', () => {
  show([
    {
      ...sundae,
      awardedTotals: { ...sundae.awardedTotals!, missing: ['unpublished'] },
    },
  ]);
  expect(cellsOf('Sundae Labs')[2]).toContain(
    'Some awards have no published amount.',
  );
});

test('a source that could not be read is named once, above the rows', () => {
  show([
    { ...sundae, unavailableSources: ['project-catalyst'] },
    { ...base, awardedTotals: { totals: [], missing: ['catalyst'] } },
  ]);
  expect(
    screen.getAllByText('Project Catalyst could not be read'),
  ).toHaveLength(1);
});

test('the date of the saved Catalyst copy stands above the rows, when there is one', () => {
  const { unmount } = show(
    [sundae],
    {},
    { data: { ...page([sundae]), catalystReadAt: '2026-12-31T05:05:00.000Z' } },
  );
  expect(
    screen.getByText(
      'Project Catalyst awards are from our saved copy, read on 31 December 2026.',
    ),
  ).toBeInTheDocument();
  unmount();
  show([sundae]);
  expect(screen.queryByText(/saved copy/)).toBeNull();
});

test('a header sorts its column, and again the other way', () => {
  show([sundae], { sort: 'paid' });
  const header = (name: string) =>
    screen.getByRole('columnheader', { name: new RegExp(name) });
  expect(header('Paid out')).toHaveAttribute('aria-sort', 'descending');
  const press = (name: string) =>
    fireEvent.click(within(header(name)).getByRole('button'));
  press('Paid out');
  expect(change).toHaveBeenLastCalledWith({ sort: 'paid', dir: 'asc' });
  press('Name');
  expect(change).toHaveBeenLastCalledWith({ sort: 'name', dir: undefined });
  press('Awarded');
  expect(change).toHaveBeenLastCalledWith({ sort: undefined, dir: undefined });
  for (const name of ['Kind', 'Funding sources', 'Profile'])
    expect(within(header(name)).queryByRole('button')).toBeNull();
});

test('another currency is named where the amounts are sorted by it', () => {
  show([sundae], { currency: 'USDM' });
  expect(
    screen.getByText('Awarded and paid amounts are sorted by USDM.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(change.mock.lastCall?.[0]).toMatchObject({
    dir: undefined,
    currency: undefined,
  });
  expect(change.mock.lastCall?.[0]).not.toHaveProperty('view');
});

test('a phone row shows the awarded amounts and opens the other figures', () => {
  show([sundae]);
  const list = within(screen.getByRole('list', { name: 'Entities' }));
  const row = list.getByRole('link', { name: 'Sundae Labs' }).closest('li')!;
  expect(row).toHaveTextContent(/Company.*Awarded.*70,000.*USDM/);
  expect(list.queryByText('Funding sources')).toBeNull();
  const more = list.getByRole('button', {
    name: 'More figures for Sundae Labs',
  });
  expect(more).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(more);
  expect(more).toHaveAttribute('aria-expanded', 'true');
  expect(row).toHaveTextContent('Intersect, Amaru, Project Catalyst');
  expect(row).toHaveTextContent('ProfileNot claimed');
});

test('loading keeps the switch and draws rows, not cards', () => {
  const { container } = show([], {}, { data: undefined, loading: true });
  expect(screen.getByRole('button', { name: 'Table' })).toBeVisible();
  expect(container.querySelectorAll('[data-skeleton]')).toHaveLength(50);
});
