import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GroupTreasuryContracts } from '@/components/budget/TreasuryContracts';
import { EntityFundsFigures } from '@/components/entities/EntityFunds';
import { MboTreasuryContracts } from '@/components/mbos/MboTreasuryContracts';
import { locales } from '@/constants/locales';
import recorded from '@/dev/fixtures/treasuryContracts.json';
import type { EntityFunds } from '@/lib/entityProfile';
import { groupContractsSchema, linkedContract } from '@/lib/treasuryTracking';
import {
  expectNoAxeViolations,
  expectUniqueRegionNames,
  renderUi,
} from '../ui/helpers';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-28T12:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const intersect = groupContractsSchema.parse(recorded.intersect);
const amaru = groupContractsSchema.parse(recorded.amaru);
const text = (node: Element) => node.textContent!.replace(/\s/g, ' ');
const rows = (container: Element) => [
  ...container.querySelectorAll<HTMLElement>('[data-contract]'),
];
/** The figure under one label of a row, such as "Held now". */
const figure = (row: HTMLElement, label: string) =>
  text(within(row).getByText(label).nextElementSibling!);
const group = (data = intersect, locale?: string, catalog?: object) =>
  renderUi(<GroupTreasuryContracts data={data} />, locale, catalog);

test('gives each Intersect contract a row, and counts what moved between them once', async () => {
  const { container } = group();
  const [first, second] = rows(container);
  expect(figure(first, 'Received from the Cardano treasury')).toBe(
    '₳ 569,625,624.00',
  );
  expect(figure(first, 'Moved to another contract')).toBe('₳ 18,404,531.00');
  expect(figure(second, 'Paid to vendors')).toMatch(
    /^₳ 146,827,793\.72906.*USDCx.*USDM$/,
  );
  const total = container.querySelector<HTMLElement>('[data-contract-total]')!;
  expect(figure(total, 'Received from the Cardano treasury')).toBe(
    '₳ 728,135,136.00',
  );
  expect(within(total).queryByText('Moved to another contract')).toBeNull();
  expect(text(total)).toMatch(
    /Moved between these contracts, and counted once in this total:₳ 18,404,531\.00/,
  );
  expect(screen.getByText(/^As of/)).toBeVisible();
  expectUniqueRegionNames(container);
  await expectNoAxeViolations(container);
});

test('links to Sundae only for the contracts it lists, else to the address in the reader’s explorer', () => {
  const { container, unmount } = group();
  expect(
    rows(container).map((row) =>
      within(row).getByRole('link').getAttribute('href'),
    ),
  ).toEqual(
    intersect.contracts.map(
      ({ instanceId }) => `https://treasury.sundae.fi/budgets/${instanceId}`,
    ),
  );
  unmount();
  const links = rows(group(amaru).container).map((row) =>
    within(row).getByRole('link', { name: /^View contract address: / }),
  );
  expect(links).toHaveLength(10);
  links.forEach((link, i) =>
    expect(link).toHaveAttribute(
      'href',
      `https://cardanoscan.io/address/${amaru.contracts[i].address}`,
    ),
  );
});

test('says that a contract holds a token we do not know, without its raw ID', () => {
  const { container } = group(amaru);
  const row = rows(container)[0];
  expect(figure(row, 'Held now')).toMatch(/1 token we do not recognise$/);
  expect(container.innerHTML).not.toContain(
    amaru.contracts[0].assets!.find((a) => a.unit === a.ticker)!.unit,
  );
});

test('shows no total and no amount for a contract that does not balance', async () => {
  const [first, second] = intersect.contracts;
  const { container } = group({
    ...intersect,
    total: null,
    reading: { ...first.reading, state: 'unbalanced' },
    contracts: [
      {
        ...first,
        assets: null,
        uncollected: null,
        reading: { ...first.reading, state: 'unbalanced' },
      },
      second,
    ],
  });
  expect(container.querySelector('[data-contract-total]')).toBeNull();
  expect(screen.getByText(/There is no total while/)).toBeVisible();
  const [broken, good] = rows(container);
  expect(text(broken)).toMatch(/Not available.*does not balance/);
  expect(text(broken)).not.toMatch(/₳/);
  expect(within(good).getByText(/^As of/)).toBeVisible();
  await expectNoAxeViolations(container);
});

test('loads the contracts of a group, and offers another try when that fails', async () => {
  const client = () =>
    new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  const view = (slug: string) =>
    renderUi(
      <QueryClientProvider client={client()}>
        <MboTreasuryContracts
          group={slug}
          cycles={[
            { slug: '2025-cardano-budget', label: '2025 Cardano Budget' },
          ]}
        />
      </QueryClientProvider>,
    );
  api.get.mockRejectedValueOnce(new Error('down'));
  const failed = view('intersect');
  const retry = await screen.findByRole('button', { name: 'Try again' });
  api.get.mockResolvedValueOnce({ data: recorded.intersect });
  fireEvent.click(retry);
  expect(await screen.findByText('2025 Cardano Budget')).toBeVisible();
  expect(api.get).toHaveBeenLastCalledWith(
    '/funding-groups/intersect/contracts',
    expect.anything(),
  );
  failed.unmount();

  api.get.mockResolvedValueOnce({
    data: {
      group: 'alphagrowth',
      reading: null,
      contracts: [],
      total: null,
    },
  });
  const none = view('alphagrowth');
  await vi.waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
  expect(none.container).toBeEmptyDOMElement();
});

const onChain = { kind: 'on chain', readAt: '2026-12-27' } as const;
const funds: EntityFunds = {
  kind: 'figures',
  awarded: { kind: 'amount', amount: '5000000000', source: onChain },
  distributed: {
    kind: 'amount',
    amount: '936929500000',
    source: onChain,
    tokens: [{ ticker: 'USDCx', amount: '3092813.13' }],
    countedOnce: 1,
  },
  returned: { kind: 'not published' },
  sharedProjects: [
    {
      id: 'EC-0011-25 EC-0005-25',
      title: 'Shared tooling',
      url: 'https://treasury.sundae.fi/budgets/a/project/b',
      paid: [{ ticker: 'ADA', amount: '1000.5' }],
      readAt: '2026-12-26',
    },
  ],
  contracts: [linkedContract.parse(recorded.blinkLabs)],
};
const entity = (value = funds, locale?: string, catalog?: object) =>
  renderUi(
    <EntityFundsFigures
      funds={value}
      entity={{ name: 'Labs', slug: 'labs', status: 'claimed' }}
    />,
    locale,
    catalog,
  );

test('shows an entity’s ada and USDCx as two amounts, and its shared project apart', async () => {
  const { container } = entity();
  const distributed = container.querySelector<HTMLElement>(
    '[data-entity-figure="distributed"]',
  )!;
  expect(text(distributed)).toContain('₳ 936,929.50');
  expect(within(distributed).getByText(/3,092,813\.13/)).toBeVisible();
  expect(text(distributed)).toContain('is counted once');
  expect(text(distributed)).not.toContain('Shared tooling');
  const shared = screen.getByRole('region', { name: 'Shared projects' });
  expect(within(shared).getByText('Shared')).toBeVisible();
  expect(text(shared)).toMatch(/not in the totals above.*₳ 1,000\.50/);
  expect(text(shared)).toMatch(/On chain · read .*26/);
  expect(rows(container)).toHaveLength(1);
  expect(
    within(rows(container)[0]).getByRole('heading', {
      level: 4,
      name: 'Blink Labs Dingo Treasury 2026',
    }),
  ).toBeVisible();
  await expectNoAxeViolations(container);
});

test('gives the amount beside the milestones of an entity paid in a stablecoin only', () => {
  const { container } = entity({
    ...funds,
    distributed: {
      kind: 'milestones',
      completed: 3,
      total: 8,
      readAt: '2026-12-25',
      tokens: [{ ticker: 'USDCx', amount: '10' }],
    },
  });
  expect(text(container)).toMatch(/3 of 810 USDCxOn chain · read .*25/);
});

test('lists two shared projects that have one ID in two contracts', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [shared] = funds.sharedProjects!;
  entity({
    ...funds,
    sharedProjects: [
      shared,
      { ...shared, url: 'https://treasury.sundae.fi/budgets/c/project/b' },
    ],
  });
  expect(screen.getAllByText('Shared tooling')).toHaveLength(2);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

test.each(locales.variants)('has every text in %s', async (locale) => {
  const { default: catalog } = (await import(
    `../../../../messages/${locale}.json`
  )) as { default: object };
  for (const { container, unmount } of [
    group(intersect, locale, catalog),
    entity(funds, locale, catalog),
  ]) {
    expect(text(container)).not.toMatch(
      /treasuryTracking\.|entityProfile\.|\{\w+\}/,
    );
    unmount();
  }
});
