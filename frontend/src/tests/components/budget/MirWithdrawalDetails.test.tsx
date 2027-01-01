import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import {
  withdrawalMetadata,
  proposalDetailMetadata,
} from '@/lib/proposalMetadata';
import { getCatalystTransfers } from '@/services/requests/getCatalystTransfers';
import recorded from '../../lib/mirWithdrawalsResponses.json';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { default: messages } = await import('../../../../messages/en.json');
  return {
    getTranslations: async ({ namespace }: { namespace: never }) =>
      createTranslator({ locale: 'en', messages, namespace }),
  };
});

vi.mock('@/services/requests/getCatalystTransfers', () => ({
  getCatalystTransfers: vi.fn(),
}));
const readTransfers = vi.mocked(getCatalystTransfers);
beforeEach(() => {
  readTransfers.mockReset();
  readTransfers.mockResolvedValue({ transfers: [], funds: [] });
});

const { record } = recorded;
const transfer = record.mirWithdrawal;
type Withdrawal = Omit<
  typeof transfer,
  'notPaid' | 'recipients' | 'potBalance' | 'transactions'
> & {
  notPaid: { reason: string; payments: number; lovelace: string } | null;
  recipients: typeof transfer.recipients | null;
  potBalance: {
    before: typeof transfer.potBalance.before | null;
    after: typeof transfer.potBalance.after | null;
  };
  transactions: (typeof transfer.transactions)[number][];
};
const label = {
  purpose: 'Project Catalyst Fund 9',
  catalystFunds: [9],
  entity: null,
  sources: [
    { url: 'https://adastat.net/transactions/911bbe13', supports: 'The note' },
  ],
  readOn: '2026-12-30',
  reviewer: 'A Reviewer',
  reviewedOn: '2026-12-31',
};
const hashOf = (index: number) => index.toString(16).padStart(64, '0');

/** Small payments in `count` transactions of 2 ada each. */
const round = (count = 158): Partial<Withdrawal> => ({
  kind: 'round',
  epoch: 298,
  spendableEpoch: 299,
  paid: `${count * 2_000_000}`,
  certified: `${count * 2_000_000 + 119_509_588}`,
  notPaid: { reason: 'deregistered', payments: 31, lovelace: '119509588' },
  recipients: {
    count: 31_422,
    smallest: '1000000',
    median: '2500000',
    largest: '900000000',
  },
  wallets: [],
  notes: [],
  transactions: Array.from({ length: count }, (_, index) => ({
    hash: hashOf(index + 1),
    time: `2021-10-23T10:${String(index % 60).padStart(2, '0')}:00Z`,
    certificates: 200,
    certified: '2000000',
    paid: '2000000',
  })),
});

const found = (
  withdrawal: Partial<Withdrawal> & { alsoIn?: string } = {},
  paymentLabel: object | null = null,
) => {
  const value = detailFromEnvelope({
    source: 'record',
    record: {
      ...record,
      title: (paymentLabel as typeof label | null)?.purpose ?? record.title,
      paymentLabel,
      mirWithdrawal: { ...transfer, ...withdrawal },
    },
  });
  return { status: 'found' as const, value: value! };
};
const show = (...args: Parameters<typeof found>) =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalPage id={record.id} result={found(...args)} onRetry={vi.fn()} />
    </QueryClientProvider>,
  );
/** The facts come before the transactions, which repeat "Date" in their rows. */
const fact = (name: string) =>
  screen.getAllByText(name, { selector: 'dt' })[0]
    .nextElementSibling as HTMLElement;
const section = (name: string) => screen.getByRole('region', { name });

describe('the page of a MIR withdrawal', () => {
  test('a large transfer shows what was paid, to which wallet and from which balance', async () => {
    const { container } = show();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Transfer, epoch 374' }),
    ).toBeVisible();
    expect(fact('Paid')).toHaveTextContent('33,901,607.403799');
    expect(fact('Certified')).toHaveTextContent('33,901,607.403799');
    expect(fact('Paid from')).toHaveTextContent('Treasury');
    expect(fact('Date (UTC)')).toHaveTextContent(/2022/);
    expect(fact('Epoch')).toHaveTextContent('374, could be spent from 375');
    expect(fact('Wallet')).toHaveTextContent('stake1uypy44');
    expect(fact('Treasury before')).toHaveTextContent('1,090,284,059');
    expect(fact('Treasury after')).toHaveTextContent('1,056,673,748');
    expect(fact('Share of the balance paid')).toHaveTextContent('3.1%');
    expect(screen.queryByText('Smallest')).toBeNull();
    await expectNoAxeViolations(container);
  });

  test('has no empty part for a poll, a vote, a requested amount or a proposer', () => {
    const { container } = show();
    expect(container).not.toHaveTextContent(
      /requested|remaining|\bpolls?\b|DRep|proposer|funding steps|not published|not imported|not applicable/i,
    );
  });

  test('says that genesis keys approved it, and names no holder without a source', () => {
    show();
    const approval = section('Who approved it');
    expect(approval).toHaveTextContent('There was no governance vote.');
    expect(approval).toHaveTextContent('5 of the 7 genesis keys signed');
    expect(within(approval).getAllByRole('listitem')).toHaveLength(5);
    expect(within(approval).getAllByText('Holder not confirmed')).toHaveLength(
      5,
    );
  });

  test('names a holder that a public source confirms', () => {
    show({
      signedBy: [
        { ...transfer.signedBy[0], holder: 'EMURGO' as never },
        transfer.signedBy[1],
      ],
    });
    const [first, second] = within(section('Who approved it')).getAllByRole(
      'listitem',
    );
    expect(first).toHaveTextContent('EMURGO');
    expect(second).toHaveTextContent('Holder not confirmed');
  });

  test('a fact that nobody found reads "Not on record", never zero', () => {
    show({
      signedBy: [],
      spendableEpoch: null as never,
      recipients: null,
      wallets: [],
      potBalance: { before: null, after: transfer.potBalance.after },
    });
    expect(section('Who approved it')).toHaveTextContent('Not on record');
    expect(section('Who approved it')).not.toHaveTextContent('0 of the 7');
    for (const name of [
      'Recipients',
      'Treasury before',
      'Share of the balance paid',
    ])
      expect(fact(name)).toHaveTextContent('Not on record');
  });

  test('an unconfirmed purpose is marked, guesses nothing and still shows the note', () => {
    show();
    expect(screen.getByText('Purpose not confirmed')).toBeVisible();
    const purpose = section('What it was for');
    expect(purpose).toHaveTextContent('No source that we checked');
    expect(purpose).toHaveTextContent('{"0":{"catalyst":"seed-fund9"}}');
    expect(purpose).not.toHaveTextContent(/probably|Project Catalyst/);
  });

  test('a confirmed purpose has its sources, and who checked it and when', () => {
    show({}, label);
    expect(
      screen.getByRole('heading', { level: 1, name: label.purpose }),
    ).toHaveAttribute('lang', 'en');
    expect(screen.getByText('Purpose confirmed')).toBeVisible();
    const purpose = section('What it was for');
    expect(
      within(purpose).getByRole('link', { name: /adastat\.net: The note/ }),
    ).toHaveAttribute('href', label.sources[0].url);
    expect(purpose).toHaveTextContent(/Source read on .*2026/);
    expect(purpose).toHaveTextContent(/Checked by A Reviewer on .*2026/);
    expect(purpose).not.toHaveTextContent('No source that we checked');
  });

  test('a confirmed Catalyst transfer links to its fund and to the entities funded in it', async () => {
    readTransfers.mockResolvedValue({
      transfers: [],
      funds: [
        { fund: 9, entities: [{ slug: 'lido-nation', name: 'Lido Nation' }] },
      ],
    });
    show({}, label);
    const purpose = section('What it was for');
    expect(
      within(purpose).getByRole('link', {
        name: /Fund 9 on the Project Catalyst website/,
      }),
    ).toHaveAttribute('href', 'https://projectcatalyst.io/funds/9');
    fireEvent.click(
      await within(purpose).findByRole('button', { name: /1 funded entity/ }),
    );
    expect(
      within(screen.getByRole('dialog')).getByRole('link', {
        name: 'Lido Nation',
      }),
    ).toHaveAttribute('href', expect.stringContaining('/lido-nation'));
  });

  test.each([
    ['an unconfirmed transfer', {}, null],
    ['voter rewards', round(), label],
  ])('links no fund for %s', (_, withdrawal, paymentLabel) => {
    const { container } = show(withdrawal, paymentLabel);
    expect(container.querySelector('a[href*="projectcatalyst.io"]')).toBeNull();
    expect(readTransfers).not.toHaveBeenCalled();
  });

  test('a transfer whose wallet is not on record does not claim that we withhold it', () => {
    const { container } = show({ wallets: [] });
    expect(container).not.toHaveTextContent('We do not list the people');
    expect(fact('Recipients')).toHaveTextContent('1 wallet');
  });

  test('October 2021 uses the same layout, with its wallets, note and report link', async () => {
    const wallets = Array.from({ length: 6 }, (_, index) => ({
      stakeAddress: `stake1u${index}pre`,
      paid: '53033330000000',
    }));
    const { container } = show(
      {
        pot: 'reserves',
        epoch: 298,
        paid: '318199980000000',
        certified: '318199980000000',
        recipients: { ...transfer.recipients, count: 6 },
        wallets,
        transactions: [
          {
            ...transfer.transactions[0],
            certified: '318199980000000',
            paid: '318199980000000',
          },
        ],
      },
      {
        ...label,
        purpose: null,
        sources: [{ url: 'https://report.example/r.pdf', supports: 'Report' }],
      },
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Payments to six wallets, epoch 298',
      }),
    ).toBeVisible();
    expect(within(fact('Wallets')).getAllByRole('listitem')).toHaveLength(6);
    expect(container).toHaveTextContent('It is in no treasury total.');
    expect(fact('Reserves before')).toBeVisible();
    const purpose = section('What it was for');
    expect(
      within(purpose).getByRole('link', { name: /Investigation report/ }),
    ).toHaveAttribute('href', 'https://report.example/r.pdf');
    expect(purpose).toHaveTextContent('Commissioned by Input Output');
    expect(screen.queryByText(/^Purpose (not )?confirmed$/)).toBeNull();
    await expectNoAxeViolations(container);
  });

  test('small payments show only how many, and the smallest, middle and largest', () => {
    const { container } = show(round());
    expect(fact('Recipients')).toHaveTextContent('31,422 wallets');
    expect(fact('Smallest')).toHaveTextContent(/₳\s?1$|₳\s?1\.0/);
    expect(fact('Middle')).toHaveTextContent('2.5');
    expect(fact('Largest')).toHaveTextContent('900');
    expect(container).toHaveTextContent(
      'We do not list the people who were paid.',
    );
    expect(container.innerHTML).not.toContain('stake1');
  });

  test.each([
    ['deregistered', /31 payments.*119\.509588.*no longer registered/],
    ['replaced', /31 payments.*119\.509588.*later certificate/],
  ])(
    'says in plain words why less was paid than certified: %s',
    (reason, text) => {
      const { container } = show({
        ...round(),
        notPaid: { reason, payments: 31, lovelace: '119509588' },
      });
      expect(container).toHaveTextContent(text);
    },
  );

  test('pages 158 transactions, which the keyboard reaches and which add up to the amount paid', () => {
    show(round());
    const transactions = section('Transactions');
    const amounts: number[] = [];
    const read = () => {
      const [, ...rows] = within(transactions).getAllByRole('row');
      for (const row of rows)
        amounts.push(
          Number(
            within(row)
              .getAllByRole('cell')
              .at(-1)!
              .textContent!.match(/[\d.]+/)![0],
          ),
        );
      return rows.length;
    };
    expect(read()).toBe(25);
    for (const expected of [25, 25, 25, 25, 25, 8]) {
      const next = within(transactions).getByRole('button', { name: /next/i });
      next.focus();
      expect(next).toHaveFocus();
      fireEvent.click(next);
      expect(read()).toBe(expected);
    }
    expect(amounts).toHaveLength(158);
    expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(316);
  });

  test('a transaction that paid another withdrawal too links to it', () => {
    const [transaction] = transfer.transactions;
    show({
      transactions: [
        { ...transaction, alsoIn: 'mir-treasury-278-round' } as never,
      ],
    });
    expect(
      within(within(section('Transactions')).getByRole('table')).getByRole(
        'link',
        { name: 'Small payments, epoch 278' },
      ),
    ).toHaveAttribute(
      'href',
      expect.stringContaining(
        '/cardano-governance-proposals/mir-treasury-278-round',
      ),
    );
  });
});

describe('what a search engine and a shared link show', () => {
  const metadata = async (paymentLabel: object | null) => {
    const result = found({}, paymentLabel);
    return proposalDetailMetadata(
      'en',
      record.id,
      result,
      undefined,
      null,
      await withdrawalMetadata('en', result),
    );
  };

  test('its own title and a description with the amount, pot, date and approval', async () => {
    const { title, description, openGraph } = await metadata(null);
    expect(title).toBe('Transfer, epoch 374');
    expect(description).toBe(
      '₳\u00a033,901,607 paid from the treasury in epoch 374 (Nov 8, 2022). Approved by genesis keys, with no governance vote.',
    );
    expect(openGraph).toMatchObject({ title, description });
  });

  test('a confirmed purpose keeps the epoch, because four transfers share one purpose', async () => {
    expect((await metadata(label)).title).toBe(
      'Project Catalyst Fund 9, epoch 374',
    );
  });
});
