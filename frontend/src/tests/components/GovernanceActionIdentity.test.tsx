import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GovernanceActionDetail } from '@/components/governance/GovernanceActionDetail';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import { governanceActionRef } from '@/lib/governanceActionId';
import { updatePreferences, resetPreferences } from '@/lib/preferences/store';
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useAccountBoundSession: () => ({ session: { data: null } }),
}));

vi.mock('@/constants/urls', async (original) => {
  const actual = await original<typeof import('@/constants/urls')>();
  return {
    ...actual,
    urls: { ...actual.urls, ipfsGateway: 'https://gateway.example' },
  };
});
const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ refresh }),
}));
const labels = {
  home: 'Home',
  proposals: 'Proposals',
  onChain: 'On chain',
  action: 'Action',
  votes: 'Votes',
};
const record = () =>
  governanceActionDetailRecord.parse(structuredClone(fixture.record));
function show(r = record()) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const actionRef = governanceActionRef(r.id);
  client.setQueryData(['public-network-sentiment', actionRef], {
    action: actionRef,
    network: null,
    pool: null,
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <GovernanceActionDetail
        record={r}
        labels={labels}
        copyUrl="https://www.1694.io/en/test"
      />
    </QueryClientProvider>,
  );
}
test('Identity renders and copies every complete value, with lifecycle deposit caveat', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const r = record();
  show(r);
  const card = within(screen.getByRole('region', { name: 'Identity' }));
  const values = [
    `${r.identity.txHash}#${r.identity.certIndex}`,
    r.id,
    'Info action',
    r.anchor.url!,
    r.anchor.hash!,
    '₳ 100,000.00',
    r.identity.depositReturnAddress!,
  ];
  const names = [
    'Governance action ID',
    'CIP-129 ID',
    'Type',
    'Anchor address',
    'Anchor hash',
    'Deposit',
    'Deposit return address',
  ];
  for (let i = 0; i < names.length; i++) {
    expect(card.getByText(values[i])).toBeVisible();
    fireEvent.click(card.getByRole('button', { name: `Copy ${names[i]}` }));
    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        i === 5 ? '100000000000' : values[i],
      ),
    );
  }
  expect(
    card.queryByText('No entity has claimed this action.'),
  ).not.toBeInTheDocument();
  expect(card.getByText(/not proof of a credit/)).toBeVisible();
});
for (const state of ['match', 'mismatch', 'unreachable'] as const)
  for (const theme of ['light', 'dark'])
    test(`${state} anchor, ${theme}: visible state, status, votes and axe`, async () => {
      const r = record();
      r.anchor.state = state;
      r.title = 'External title';
      r.anchor.abstract = '日本語の公開概要 <script>not executable</script>';
      document.documentElement.dataset.theme = theme;
      const { container } = show(r);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        state === 'unreachable' ? 'Title unavailable' : 'External title',
      );
      const identity = within(screen.getByRole('region', { name: 'Identity' }));
      expect(
        identity.getByText(
          state === 'match'
            ? 'Hash matches the file'
            : state === 'mismatch'
              ? 'Hash does not match'
              : 'File not reached',
        ),
      ).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Status' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Votes' })).toBeVisible();
      if (state === 'unreachable') {
        expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
        expect(screen.queryByText(r.anchor.abstract)).toBeNull();
      } else {
        expect(
          screen.getByText(r.anchor.abstract).closest('[translate="no"]'),
        ).toHaveAttribute('translate', 'no');
        expect(container.querySelector('script')).toBeNull();
      }
      if (state === 'mismatch')
        expect(screen.getByRole('alert')).toHaveTextContent(
          'The anchor file does not match its hash',
        );
      (container.querySelector('.md\\:hidden') as HTMLElement).style.display =
        'none';
      await expectNoAxeViolations(container);
      delete document.documentElement.dataset.theme;
    });
test('transaction uses saved explorer, not the action view preference', () => {
  updatePreferences({ explorer: 'cexplorer', governanceActionView: 'govtool' });
  show();
  expect(
    screen.getByRole('link', { name: /View transaction/ }),
  ).toHaveAttribute('href', expect.stringContaining('cexplorer.io/tx/'));
  resetPreferences();
});
test('no anchor state is not represented as a successful verification', () => {
  const r = record();
  r.anchor.state = null;
  show(r);
  expect(screen.getByText('Anchor not verified')).toBeVisible();
  expect(screen.queryByText('Hash matches the file')).toBeNull();
});

test('retry refreshes the record rather than fetching raw anchor metadata', () => {
  const r = record();
  r.anchor.state = 'unreachable';
  show(r);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(refresh).toHaveBeenCalledTimes(1);
});
test('unsafe anchor schemes are visible as identity but never executable links', () => {
  const r = record();
  r.anchor.url = 'javascript:alert(1)';
  show(r);
  expect(screen.getByText(r.anchor.url)).toBeVisible();
  expect(screen.queryByRole('link', { name: /Read on ipfs/ })).toBeNull();
});

test('IPFS anchors use our public gateway and retain their original copied address', () => {
  const r = record();
  r.anchor.url = 'ipfs://bafy-public/anchor.json';
  show(r);
  expect(screen.getByRole('link', { name: /Read on ipfs/ })).toHaveAttribute(
    'href',
    'https://ipfs.2lovelaces.com/cid/bafy-public/anchor.json',
  );
  expect(screen.getByText(r.anchor.url)).toBeVisible();
});
for (const state of ['released', 'unknown'] as const)
  test(`deposit ${state} is not evidence of a chain credit`, () => {
    const r = record();
    r.identity.depositState = state;
    show(r);
    expect(
      screen.getByText(
        state === 'released'
          ? 'Returned when the action ended'
          : 'Deposit state unavailable',
      ),
    ).toBeVisible();
    expect(screen.getByText(/not proof of a credit/)).toBeVisible();
  });
