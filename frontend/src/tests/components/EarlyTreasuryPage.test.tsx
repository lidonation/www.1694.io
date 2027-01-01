import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { EarlyTreasuryPage } from '@/components/analytics/EarlyTreasuryPage';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import { getCatalystTransfers } from '@/services/requests/getCatalystTransfers';
import { getEarlyTreasuryPayments } from '@/services/requests/getEarlyTreasuryPayments';
import messages from '../../../messages/en.json';
import { earlyTreasuryFixture, reportLabel } from '../fixtures/earlyTreasury';
import { expectNoAxeViolations } from './ui/helpers';

vi.mock('@/services/requests/getEarlyTreasuryPayments', () => ({
  getEarlyTreasuryPayments: vi.fn(),
}));
vi.mock('@/services/requests/getCatalystTransfers', () => ({
  getCatalystTransfers: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics/treasury-before-governance',
}));
const network = vi.hoisted(() => ({ value: 'mainnet' }));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  get CONFIGURED_NETWORK() {
    return network.value;
  },
}));
const read = vi.mocked(getEarlyTreasuryPayments);
const readTransfers = vi.mocked(getCatalystTransfers);
beforeEach(() => {
  read.mockReset();
  network.value = 'mainnet';
  resetPreferences();
  readTransfers.mockReset().mockRejectedValue(new Error('503'));
});

function page() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <EarlyTreasuryPage />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
async function tables(labels?: Parameters<typeof earlyTreasuryFixture>[0]) {
  read.mockResolvedValue(earlyTreasuryFixture(labels));
  const view = page();
  const treasury = await screen.findByRole('table', {
    name: 'Paid from the treasury',
  });
  const reserves = screen.getByRole('table', {
    name: 'Paid from the reserves',
  });
  const row = (table: HTMLElement, epoch: number, text: string) =>
    within(table)
      .getAllByRole('row')
      .find(
        ({ textContent }) =>
          textContent!.includes(`Epoch ${epoch}`) &&
          textContent!.includes(text),
      )!;
  return { ...view, treasury, reserves, row };
}
const explained = () =>
  screen.getByText(/Move Instantaneous Rewards \(MIR\) certificates/);

test('lists both pots newest first, each with its own total and never a sum of the two', async () => {
  const { container, treasury, reserves } = await tables();
  const epochs = (table: HTMLElement) =>
    within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => Number(/Epoch (\d+)/.exec(row.textContent!)![1]));
  expect(epochs(treasury)).toEqual([
    495, 471, 441, 409, 374, 374, 341, 341, 322, 320, 300, 298, 278, 278, 247,
    242, 241,
  ]);
  expect(epochs(reserves)).toEqual([298, 297, 285, 271, 208]);

  // Money writes a no-break space after the sign.
  const figure = (label: string) =>
    screen
      .getByText(label, { selector: 'dt' })
      .parentElement!.textContent!.replace(/\s/g, ' ');
  expect(figure('Total paid')).toMatch(/₳ 302,274,674\.81.*17 entries$/);
  expect(figure('9 large transfers')).toMatch(
    /₳ 290,742,586\.58.*To 2 wallets$/,
  );
  expect(figure('Small payments')).toMatch(
    /₳ 11,532,088\.24.*121,589 payments in 8 rounds$/,
  );
  const { paid } = earlyTreasuryFixture().reserves;
  expect(figure('Total paid from the reserves')).toContain(
    `₳ ${Number(BigInt(paid) / BigInt(1_000_000)).toLocaleString('en')}`,
  );
  expect(figure('Total paid from the reserves')).toContain(
    '4 entries · A test payment in epoch 297 is not counted',
  );
  // 302 million and 913 million ada.
  expect(container.textContent).not.toMatch(/1,21\d,\d{3},\d{3}/);
});

test('a confirmed purpose shows with its source, and any other entry says that it is not confirmed', async () => {
  const { treasury, row } = await tables({
    'mir-treasury-374-transfer': {
      purpose: 'Project Catalyst Fund 9',
      sources: [
        {
          url: 'https://docs.projectcatalyst.io/fund9',
          supports: 'Lists the wallet.',
        },
      ],
    },
  });
  const transfer = row(treasury, 374, 'One transfer to one wallet');
  expect(transfer).toHaveTextContent('Project Catalyst Fund 9');
  expect(transfer).not.toHaveTextContent('Purpose not confirmed');
  expect(
    within(transfer).getByRole('link', {
      name: /^docs\.projectcatalyst\.io: Lists the wallet\./,
    }),
  ).toHaveAttribute('href', 'https://docs.projectcatalyst.io/fund9');

  const round = row(treasury, 374, 'Small payments to 8,420 wallets');
  expect(round).toHaveTextContent('Purpose not confirmed');
  expect(round).toHaveTextContent('No source found yet');
  expect(round).toHaveTextContent('November 8, 2022');
  expect(round).toHaveTextContent('₳ 5,530,456.60');
});

test('a source without a usable address shows as text and does not break the page', async () => {
  const { treasury, row } = await tables({
    'mir-treasury-374-transfer': {
      purpose: 'Project Catalyst Fund 9',
      sources: [{ url: 'not an address', supports: 'Lists the wallet.' }],
    },
  });
  const transfer = row(treasury, 374, 'One transfer to one wallet');
  expect(transfer).toHaveTextContent('Lists the wallet.');
  expect(
    within(transfer).queryByRole('link', { name: /Lists the wallet/ }),
  ).toBeNull();
});

test('a payment over several days is a range of dates, and one relative date', async () => {
  const { reserves, row } = await tables();
  const dates = () =>
    row(reserves, 285, '').querySelectorAll('td:first-child time');
  expect(dates()).toHaveLength(2);
  act(() => setPreference('dates', 'relative'));
  expect(dates()).toHaveLength(1);
});

test('October 2021 has the report and who commissioned it, and no purpose or badge of ours', async () => {
  const { reserves, row } = await tables({
    'mir-reserves-298-transfer': reportLabel,
  });
  const entry = row(reserves, 298, '');
  expect(entry).toHaveTextContent('October 23, 2021');
  expect(entry).toHaveTextContent('₳ 318,199,980.00');
  expect(entry).toHaveTextContent('Payments to 6 wallets');
  expect(entry).toHaveTextContent('Commissioned by Input Output');
  expect(entry).not.toHaveTextContent('Purpose not confirmed');
  expect(
    within(entry).getByRole('link', { name: /^Investigation report/ }),
  ).toHaveAttribute('href', reportLabel.sources[0].url);
  expect(
    within(entry).getByRole('link', { name: /^Transaction 03b02cff/ }),
  ).toBeVisible();
  expect(row(reserves, 297, '')).toHaveTextContent('Test');
});

test('a transaction with both kinds of payment names the other entry', async () => {
  const { treasury, row } = await tables();
  expect(row(treasury, 278, 'One transfer to one wallet')).toHaveTextContent(
    'Also in: Small payments, epoch 278',
  );
});

test('each entry links to the page of its withdrawal: by its purpose, or by what it was while none is confirmed', async () => {
  const { treasury, row } = await tables({
    'mir-treasury-374-transfer': {
      purpose: 'Project Catalyst Fund 9',
      sources: [],
    },
  });
  const page = (epoch: number, text: string, name: string) =>
    within(row(treasury, epoch, text))
      .getByRole('link', { name })
      .getAttribute('href');
  expect(
    page(374, 'Fund 9', 'Project Catalyst Fund 9. Transfer, epoch 374'),
  ).toContain('/cardano-governance-proposals/mir-treasury-374-transfer');
  const transfer = 'One transfer to one wallet';
  expect(page(278, transfer, `${transfer}. Transfer, epoch 278`)).toContain(
    '/cardano-governance-proposals/mir-treasury-278-transfer',
  );
  expect(page(278, transfer, 'Small payments, epoch 278')).toContain(
    '/cardano-governance-proposals/mir-treasury-278-round',
  );
});

test('a network whose withdrawals are not on record links to no withdrawal page', async () => {
  network.value = 'preview';
  const { container } = await tables();
  expect(
    container.querySelector('a[href*="/cardano-governance-proposals/"]'),
  ).toBeNull();
});

test('the transactions of a round open in a dialog, 25 at a time', async () => {
  const { treasury, row } = await tables();
  fireEvent.click(
    within(row(treasury, 298, 'Small payments')).getByRole('button', {
      name: '158 transactions. Transactions: Small payments, epoch 298',
    }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: 'Transactions: Small payments, epoch 298',
  });
  const first = within(dialog).getAllByRole('listitem')[0].textContent;
  expect(within(dialog).getAllByRole('link')).toHaveLength(25);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
  expect(within(dialog).getAllByRole('link')).toHaveLength(25);
  expect(within(dialog).getAllByRole('listitem')[0].textContent).not.toBe(
    first,
  );
});

test('no address is on the page, which says why', async () => {
  const { container } = await tables();
  expect(container.innerHTML).not.toContain('stake1');
  expect(container).toHaveTextContent(
    'We do not list the people who received small payments.',
  );
});

test('the explanation shows while the payments load, without any amount', () => {
  read.mockReturnValue(new Promise(() => {}));
  const { container } = page();
  expect(explained()).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Loading payments…');
  expect(container).not.toHaveTextContent('₳');
});

test('a gateway failure shows no amount, and "Try again" reads the payments again', async () => {
  read.mockRejectedValueOnce(new Error('503'));
  const { container } = page();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The payments could not be loaded',
  );
  expect(explained()).toBeVisible();
  expect(container).not.toHaveTextContent(/₳|entries/);
  await expectNoAxeViolations(container);

  read.mockResolvedValue(earlyTreasuryFixture());
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('table', { name: 'Paid from the treasury' }),
  ).toBeInTheDocument();
});

test('a network without such payments shows one line', async () => {
  const none = { paid: '0', payments: 0, entries: [] };
  read.mockResolvedValue({ treasury: none, reserves: none });
  const { container } = page();
  expect(
    await screen.findByText(
      'This network has no payments from before governance.',
    ),
  ).toBeVisible();
  expect(container).not.toHaveTextContent('₳');
});

test('the page has no accessibility violations', async () => {
  const { container } = await tables({
    'mir-reserves-298-transfer': reportLabel,
  });
  await expectNoAxeViolations(container);
});

const catalystLabel = (catalystFunds: number[]) => ({
  purpose: 'Project Catalyst',
  catalystFunds,
  sources: [{ url: 'https://example.org/fund', supports: 'The fund.' }],
});

test('a Catalyst transfer links to each of its funds and to the entities funded in it', async () => {
  readTransfers.mockResolvedValue({
    transfers: [],
    funds: [
      { fund: 13, entities: [] },
      {
        fund: 12,
        entities: [
          { slug: 'blink-labs', name: 'Blink Labs' },
          { slug: 'txpipe', name: 'TxPipe' },
        ],
      },
    ],
  });
  const { container, treasury, row } = await tables({
    'mir-treasury-495-transfer': catalystLabel([12, 13]),
  });
  const transfer = within(row(treasury, 495, 'One transfer'));
  for (const fund of [12, 13])
    expect(
      transfer.getByRole('link', { name: new RegExp(`^Fund ${fund} on`) }),
    ).toHaveAttribute('href', `https://projectcatalyst.io/funds/${fund}`);
  const open = await transfer.findByRole('button', {
    name: '2 funded entities. Entities funded in Project Catalyst Fund 12',
  });
  expect(transfer.queryByRole('button', { name: /Fund 13/ })).toBeNull();
  await expectNoAxeViolations(container);

  fireEvent.click(open);
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/is not split between them/)).toBeVisible();
  expect(
    dialog.getByRole('link', { name: 'Blink Labs' }).getAttribute('href'),
  ).toMatch(/\/cardano-treasury-funded-entities\/blink-labs$/);
  expect(dialog.getAllByRole('link')).toHaveLength(2);
});

test('the funds stay linked when their entities cannot be read, and voter rewards have no fund link', async () => {
  const { treasury, row } = await tables({
    'mir-treasury-374-transfer': catalystLabel([9]),
    'mir-treasury-374-round': catalystLabel([9]),
  });
  expect(
    within(row(treasury, 374, 'One transfer')).getByRole('link', {
      name: /^Fund 9 on/,
    }),
  ).toBeVisible();
  expect(
    within(treasury).getAllByRole('link', { name: /^Fund 9 on/ }),
  ).toHaveLength(1);
  expect(
    within(treasury).queryByRole('button', { name: /funded entit/ }),
  ).toBeNull();
});

test('an unconfirmed transfer names no fund and asks for none', async () => {
  const { treasury } = await tables();
  expect(within(treasury).queryByRole('link', { name: /^Fund/ })).toBeNull();
  expect(readTransfers).not.toHaveBeenCalled();
});
