import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/en.json';
import { treasuryFixture } from '../fixtures/treasury';
import { TreasuryAnalytics } from '@/components/analytics/TreasuryAnalytics';
import type {
  TreasuryAnalytics as Response,
  TreasuryDistribution,
} from '@/components/analytics/treasury.types';
import { useTreasuryAnalytics } from '@/hooks/useTreasuryAnalytics';
import { expectNoAxeViolations, expectUniqueRegionNames } from './ui/helpers';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useTreasuryAnalytics', () => ({
  useTreasuryAnalytics: vi.fn(),
}));

const zero = {
  received: '0',
  otherIn: '0',
  paid: '0',
  sentOut: '0',
  depositOut: '0',
  returned: '0',
  held: '0',
};
const reading = {
  state: 'current' as const,
  readAt: '2026-12-02T12:00:00.000Z',
  block: 14366359,
};
function distribution(): TreasuryDistribution {
  const source = {
    name: 'Cardano treasury contracts',
    latestEpoch: 671,
    readAt: reading.readAt,
    readAtKind: 'successful_sync' as const,
  };
  return {
    flows: {
      status: 'complete',
      source,
      onRecordFrom: 576,
      reasons: [],
      data: {
        uncollected: '0',
        assets: [
          {
            unit: 'lovelace',
            ticker: 'ADA',
            decimals: 6,
            series: [
              { ...zero, epoch: 670, received: '90000000', held: '90000000' },
              {
                epoch: 671,
                received: '0',
                otherIn: '1000000',
                paid: '20000001',
                sentOut: '30000000',
                depositOut: '0',
                returned: '4000000',
                held: '36999999',
              },
            ],
          },
          {
            unit: 'usdm',
            ticker: 'USDM',
            decimals: 6,
            series: [
              { ...zero, epoch: 670 },
              {
                ...zero,
                epoch: 671,
                otherIn: '7000000',
                paid: '2500000',
                held: '4500000',
              },
            ],
          },
          {
            unit: 'usdcx',
            ticker: 'USDCx',
            decimals: 6,
            series: [
              { ...zero, epoch: 670 },
              { ...zero, epoch: 671 },
            ],
          },
        ],
      },
    },
    reading,
    unavailable: [],
    coverage: {
      status: 'complete',
      source,
      onRecordFrom: null,
      reasons: [],
      data: {
        throughEpoch: 671,
        enacted: '804427136000000',
        contracts: '752077136000000',
        wallets: '52350000000000',
        unrecognised: '0',
      },
    },
  };
}

function page(
  change: (own: TreasuryDistribution) => void = () => {},
  query = 'from=670&to=671',
  period: Partial<Response['period']> = {},
) {
  const own = distribution();
  change(own);
  const fixture = treasuryFixture();
  const data: Response = {
    ...fixture,
    period: { ...fixture.period, ...period },
    distribution: own,
  };
  window.history.replaceState(null, '', `/en/analytics?${query}`);
  vi.mocked(useTreasuryAnalytics).mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useTreasuryAnalytics>);
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={en}
      timeZone="UTC"
      now={new Date('2026-12-02T12:30:00Z')}
    >
      <TreasuryAnalytics />
    </NextIntlClientProvider>,
  );
}
const card = (asset: string) =>
  screen.getByRole('region', {
    name: `Treasury contract payouts and returns: ${asset}`,
  });

test('each asset has its own card, with the coverage beside the ada figures', async () => {
  const { container } = page();
  const ada = card('ada');
  expect(ada).toHaveTextContent(
    '₳ 20 was paid to vendors, ₳ 30 was sent out directly and ₳ 4 was returned',
  );
  expect(ada).toHaveTextContent('The contracts held ₳ 37 in epoch 671.');
  expect(ada).toHaveTextContent(
    'Up to epoch 671, 93.5% of the ₳ 804.43M enacted went to contracts we track.',
  );
  expect(ada).toHaveTextContent('As of December 2, 2026');
  expect(ada.querySelectorAll('[data-chart-svg]')).toHaveLength(3);
  // Tokens never came from the Cardano treasury, and carry their own name.
  expect(card('USDM')).toHaveTextContent('2.5 USDM was paid to vendors');
  expect(card('USDM')).not.toHaveTextContent('₳');
  expect(card('USDM')).toHaveTextContent('Other money in: USDM');
  expect(card('USDM')).not.toHaveTextContent('Received from');
  expect(
    screen.getByText('Treasury contract', { selector: 'dt' }),
  ).toBeInTheDocument();
  expectUniqueRegionNames(container);
  await expectNoAxeViolations(ada);
});

test('one table has every figure exactly, for each asset', () => {
  const { container } = page(undefined, 'from=670&to=671&view=table');
  const table = within(card('ada')).getByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((n) => n.textContent),
  ).toEqual([
    'Epoch',
    'Received from the Cardano treasury',
    'Other money in',
    'Paid to vendors',
    'Sent out directly',
    'Returned to the Cardano treasury',
    'Held at the end of the epoch',
  ]);
  const [, newest] = within(table).getAllByRole('row');
  expect(newest).toHaveTextContent('671');
  expect(newest).toHaveTextContent('₳ 20.000001');
  expect(newest).toHaveTextContent('₳ 36.999999');
  const tokens = within(card('USDM'));
  expect(
    tokens.queryByRole('columnheader', { name: /Received/ }),
  ).not.toBeInTheDocument();
  expect(tokens.getAllByRole('row')[1]).toHaveTextContent('4.5 USDM');
  expectUniqueRegionNames(container);
});

test('a contract without figures is named with its reason, and nothing is added up', async () => {
  page((own) => {
    own.flows = {
      ...own.flows,
      status: 'unavailable',
      data: null,
      reasons: ['contracts_unavailable'],
    };
    own.unavailable = [
      {
        instanceId: '9'.repeat(56),
        name: 'Test budget',
        reading: { ...reading, state: 'unbalanced' },
      },
      {
        instanceId: '8'.repeat(56),
        name: null,
        reading: { state: 'not-read', readAt: null, block: null },
      },
    ];
  });
  for (const asset of ['ada', 'USDM', 'USDCx']) {
    const own = within(card(asset));
    expect(own.getByText('Not available')).toBeInTheDocument();
    expect(own.getByText('Test budget')).toBeInTheDocument();
    expect(own.getByText('8'.repeat(56))).toBeInTheDocument();
    expect(own.getByText(/does not balance/)).toBeInTheDocument();
    expect(own.queryByText(/was paid to vendors/)).not.toBeInTheDocument();
    expect(card(asset).querySelector('[data-chart-svg]')).toBeNull();
  }
  // Where the money went is still known. It is ada, so only that card says it.
  expect(card('ada')).toHaveTextContent('93.5%');
  expect(card('USDM')).not.toHaveTextContent('93.5%');
  await expectNoAxeViolations(card('ada'));
});

test('figures that stop before the chosen period say so, once for each card', () => {
  page(
    (own) => {
      own.flows.status = 'partial';
      own.flows.reasons = ['contracts_behind'];
      own.flows.source.latestEpoch = 670;
      for (const asset of own.flows.data!.assets) asset.series.pop();
    },
    'from=560&to=671',
    { from: 560 },
  );
  for (const asset of ['ada', 'USDM', 'USDCx']) {
    const own = within(card(asset));
    expect(own.getAllByText(/^Figures end at epoch 670/)).toHaveLength(1);
    expect(own.getAllByText('Not on record before epoch 576')).toHaveLength(1);
  }
});

test('coverage names unknown contracts and never rounds a gap up to 100%', () => {
  page((own) => {
    own.coverage.data = {
      throughEpoch: 671,
      enacted: '1000000000000',
      contracts: '999999000000',
      wallets: '0',
      unrecognised: '1000000',
    };
  });
  expect(card('ada')).toHaveTextContent('99.9%');
  expect(card('ada')).toHaveTextContent(
    '₳ 1 went to contracts we do not recognise yet.',
  );
});

test('missing coverage is said, and stale figures keep their date and a warning', () => {
  page((own) => {
    own.coverage = { ...own.coverage, status: 'unavailable', data: null };
    own.reading = { ...reading, state: 'stale' };
    own.flows.data!.uncollected = '5000000';
  });
  const ada = card('ada');
  expect(ada).toHaveTextContent('The share of enacted money');
  expect(ada).toHaveTextContent('These figures may be out of date');
  expect(ada).toHaveTextContent('Approved, not yet in the contract: ₳ 5');
  expect(ada).toHaveTextContent('₳ 20 was paid to vendors');
});

test('a failed read offers a retry; a site that does not track says so', () => {
  const failed = (own: TreasuryDistribution) => {
    own.flows = {
      ...own.flows,
      status: 'unavailable',
      data: null,
      reasons: ['source_read_failed'],
    };
    own.reading = null;
  };
  const { unmount } = page(failed);
  const retry = within(card('ada')).getByRole('button', { name: 'Try again' });
  fireEvent.click(retry);
  expect(
    vi.mocked(useTreasuryAnalytics).mock.results.at(-1)!.value.refetch,
  ).toHaveBeenCalled();
  unmount();
  page((own) => {
    failed(own);
    own.reading = { state: 'off', readAt: null, block: null };
  });
  expect(card('ada')).toHaveTextContent(
    'Treasury tracking is not running on this site.',
  );
  expect(
    within(card('ada')).queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
});

test('Preview and an older API have no such cards or definition', () => {
  page();
  const own = treasuryFixture();
  for (const distribution of [null, undefined]) {
    vi.mocked(useTreasuryAnalytics).mockReturnValue({
      data: { ...own, distribution },
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useTreasuryAnalytics>);
    const { container, unmount } = render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <TreasuryAnalytics />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('[id^=treasury-contracts]')).toBeNull();
    expect(within(container).queryByText('Treasury contract')).toBeNull();
    unmount();
  }
});
