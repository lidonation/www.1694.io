import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { bech32 } from 'bech32';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider, createTranslator } from 'next-intl';
import messages from '../../../messages/en.json';
function renderUi(ui: React.ReactElement, locale: string) {
  const client = new QueryClient();
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          timeZone="UTC"
        >
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  });
}
import { VoterFrame } from '@/components/voters/VoterFrame';
import Overview from '@/app/[locale]/voters/[voterId]/page';
import type { VoterData } from '../../../types/api';
import type { WalletPayment } from '@/components/analytics/earlyTreasury.types';
import { getWalletEarlyPayments } from '@/services/requests/getWalletEarlyPayments';
import { createAgent } from '@ui-sdk/react/agent';
import { walletPayment } from '../fixtures/earlyTreasury';
import { expectNoAxeViolations } from './ui/helpers';
import { generateMetadata } from '@/app/[locale]/voters/[voterId]/layout';
import { normalizeStakeAddress } from '@/components/voters/voterPresentation';
import { transactionExplorerUrl } from '@/lib/external/urls';
import { resetVisibleAdaHandleCache } from '@/hooks/useVisibleAdaHandle';

vi.mock('next-intl/server', () => ({
  getTranslations: async () =>
    createTranslator({ locale: 'en', messages, namespace: 'voter' }),
}));

const mocks = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  auth: { isAuthenticated: false, accountInfo: null as unknown },
  path: '',
  showHandles: true,
  session: null as number | null,
  payments: [] as WalletPayment[],
}));
vi.mock('@/hooks/useShowAdaHandles', () => ({
  useShowAdaHandles: () => mocks.showHandles,
  getShowAdaHandles: () => mocks.showHandles,
}));
vi.mock('@/auth/sessionState', async (original) => ({
  ...(await original<object>()),
  sessionGeneration: () => mocks.session,
}));
vi.mock('@/hooks/useGetVoterDataByIdentityQuery', async (original) => ({
  ...(await original<
    typeof import('@/hooks/useGetVoterDataByIdentityQuery')
  >()),
  useVoterDataByIdentityQuery: () => mocks.query,
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/services/requests/getWalletEarlyPayments', () => ({
  getWalletEarlyPayments: vi.fn(async () => ({ payments: mocks.payments })),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => mocks.path,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));
const address = bech32.encode(
  'stake',
  bech32.toWords(new Uint8Array(29).fill(225)),
  128,
);
const drep = 'drep1abcdefghijk1234567890longid';
function data(): VoterData {
  return {
    address,
    stake_address: address,
    total_stake: 0,
    drep_id: drep,
    isDelegated: true,
    history_available: true,
    current_delegation: { kind: 'drep', drep_id: drep, source: 'blockfrost' },
    delegationHistory: [
      {
        drep_id: 'drep_always_abstain',
        is_current: false,
        tx_hash: 'ab'.repeat(32),
        timestamp: '2025-11-02T12:00:00Z',
        delegation_epoch: 548,
      },
      {
        drep_id: drep,
        drep_name: '',
        is_current: true,
        tx_hash: 'cd'.repeat(32),
        timestamp: '2026-03-14T12:00:00Z',
        delegation_epoch: 571,
      },
    ],
  };
}
function show(
  value: VoterData | null = data(),
  extra = {},
  locale = 'en',
  impact = false,
) {
  mocks.query = {
    voterData: value,
    isVoterDataLoading: false,
    fetchError: null,
    refetch: vi.fn(),
    isFetching: false,
    ...extra,
  };
  mocks.auth = { isAuthenticated: false, accountInfo: null };
  mocks.path = `/${locale}/voters/${address}${impact ? '/impact' : ''}`;
  return renderUi(
    <VoterFrame voterId={address}>
      {impact ? <h2>Impact body</h2> : <Overview />}
    </VoterFrame>,
    locale,
  );
}

describe('public voter page', () => {
  afterEach(() => {
    mocks.payments = [];
  });

  it('lists early payments on the Overview only, and changes no other figure', async () => {
    const figures = (except?: HTMLElement) =>
      screen
        .getAllByRole('definition')
        .filter((figure) => !except?.contains(figure))
        .map((figure) => figure.textContent);
    const without = show();
    const before = figures();
    without.unmount();
    mocks.payments = [walletPayment()];
    const overview = show();
    const name = 'Payments before governance';
    const section = await screen.findByRole('region', { name });
    expect(getWalletEarlyPayments).toHaveBeenLastCalledWith(
      address,
      expect.anything(),
    );
    expect(figures(section)).toEqual(before);
    overview.unmount();

    vi.mocked(getWalletEarlyPayments).mockClear();
    show(data(), {}, 'en', true);
    expect(getWalletEarlyPayments).not.toHaveBeenCalled();
  });
  it('owns one mono address h1, a nonvisual Overview h2, two figures and public identity only', () => {
    show();
    const title = screen.getByRole('heading', { level: 1, name: address });
    expect(title).toHaveClass('type-title-xl-mono');
    expect(title.textContent).not.toBe(address);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Overview' }),
    ).toHaveClass('sr-only');
    expect(screen.getByText('Live stake')).toBeInTheDocument();
    expect(screen.getByText('Delegating since')).toBeInTheDocument();
    expect(screen.getByText('₳ 0').closest('dd')).toHaveClass(
      'type-mono-large',
    );
    expect(screen.getAllByText(/Epoch 571/).length).toBeGreaterThan(0);
    expect(screen.queryByText('No name provided')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Edit|Claim/ }),
    ).not.toBeInTheDocument();
  });
  it('copies the whole address and reports clipboard failure honestly', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Copy stake address' }));
    expect(
      await screen.findByText(
        'Could not copy. Select and copy the address manually.',
      ),
    ).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(address);
  });
  it.each([
    ['always_abstain', 'Always abstain'],
    ['always_no_confidence', 'Always no confidence'],
    ['none', 'Not delegated'],
  ] as const)('distinguishes %s without a person link', (kind, label) => {
    show({
      ...data(),
      current_delegation: { kind, drep_id: null, source: 'blockfrost' },
    });
    const target = screen.getByRole('region', { name: 'Delegates to' });
    expect(within(target).getByText(label)).toBeInTheDocument();
    expect(within(target).queryByRole('link')).not.toBeInTheDocument();
  });
  it('marks the explicit non-first current row, keeps the canonical ID copyable for a nameless target and safe explorer links', () => {
    show();
    const rows = screen.getAllByRole('row');
    const current = rows.filter((r) => within(r).queryByText('Current'));
    expect(current).toHaveLength(1);
    const profile = within(current[0]).getByRole('link', { name: /drep1/ });
    expect(within(profile).getByText(/drep1/)).toHaveClass('font-mono');
    expect(profile).toHaveAttribute('href', `/en/dreps/${drep}/timeline`);
    expect(profile.getAttribute('aria-label')).toContain(profile.textContent);
    expect(
      within(current[0]).getByRole('button', { name: /Copy DRep ID/ }),
    ).toBeVisible();
    const tx = within(current[0]).getByRole('link', {
      name: /Cardanoscan.*new tab/,
    });
    expect(tx).toHaveAttribute('href', transactionExplorerUrl('cd'.repeat(32)));
    expect(tx).toHaveAttribute('target', '_blank');
    expect(tx).toHaveAttribute('rel', 'noopener noreferrer');
    expect(tx.getAttribute('aria-label')).toContain(
      tx.querySelector('.font-mono')?.textContent?.trim(),
    );
  });
  it('does not mark any current entry when the API marks none', () => {
    show({
      ...data(),
      delegationHistory: data().delegationHistory.map((r) => ({
        ...r,
        is_current: false,
      })),
    });
    expect(screen.queryByText('Current')).not.toBeInTheDocument();
  });
  it('distinguishes pending, failure/retry, missing and never delegated', () => {
    const { unmount } = show(null, { isVoterDataLoading: true });
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent?.includes('Loading voter')),
    ).toBe(true);
    unmount();
    const failed = show(null, { fetchError: new Error('offline') });
    expect(screen.getByText('Could not load voter')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.query.refetch).toHaveBeenCalledTimes(1);
    failed.unmount();
    const absent = show(null);
    expect(screen.getByText('Voter not found')).toBeInTheDocument();
    absent.unmount();
    // 400: the address belongs to another network, so a retry cannot help.
    for (const status of [400, 404]) {
      const refused = show(null, {
        fetchError: Object.assign(new AxiosError('refused'), {
          response: { status },
        }),
      });
      expect(screen.getByText('Voter not found')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Try again' }),
      ).not.toBeInTheDocument();
      refused.unmount();
    }
    show({
      ...data(),
      delegationHistory: [],
      current_delegation: { kind: 'none', source: 'blockfrost', drep_id: null },
    });
    expect(screen.getByText('Never delegated')).toBeInTheDocument();
    const figure = screen.getByText('Delegating since').parentElement!;
    expect(figure).toHaveTextContent('—');
    expect(figure).not.toHaveTextContent('Not available');
  });
  it('keeps loaded data and its history retry when a refetch fails', () => {
    show(
      { ...data(), history_available: false, delegationHistory: [] },
      { fetchError: new Error('offline') },
    );
    expect(screen.queryByText('Could not load voter')).not.toBeInTheDocument();
    expect(
      screen.getByText('Could not load delegation history'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.query.refetch).toHaveBeenCalledTimes(1);
  });
  it('keeps the copy status region mounted before the first copy', () => {
    show();
    const live = screen
      .getAllByRole('status')
      .find((status) => status.textContent === '');
    expect(live).toBeDefined();
  });
  it('shows a DRep name exactly as published', () => {
    const value = data();
    value.delegationHistory[1].drep_name = 'DRep';
    show(value);
    expect(
      screen.getAllByRole('link', { name: 'DRep' }).length,
    ).toBeGreaterThan(0);
  });
  it('does not turn unavailable history or balance into empty or zero', () => {
    show({
      ...data(),
      total_stake: null,
      history_available: false,
      delegationHistory: [],
    });
    expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
    expect(
      screen.getByText('Could not load delegation history'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Never delegated')).not.toBeInTheDocument();
    expect(screen.queryByText('₳ 0')).not.toBeInTheDocument();
  });
  it('preserves locale in both links and dates, and shares heading/figures with Impact', () => {
    show(data(), {}, 'de', true);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      `/de/voters/${address}`,
    );
    expect(screen.getByRole('link', { name: 'Impact' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Impact' })).toHaveAttribute(
      'href',
      `/de/voters/${address}/impact`,
    );
    expect(screen.getByText('14. März 2026')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });
  it('shows the own-page note only for an authenticated matching stake address, never account details', () => {
    const { rerender } = show();
    expect(
      screen.queryByText('This is your voter page.'),
    ).not.toBeInTheDocument();
    mocks.auth = {
      isAuthenticated: true,
      accountInfo: {
        stakeKeyBech32: address,
        email: 'private@example.test',
        name: 'Secret person',
      },
    };
    rerender(
      <VoterFrame voterId={address}>
        <Overview />
      </VoterFrame>,
    );
    expect(screen.getByText('This is your voter page.')).toBeInTheDocument();
    expect(screen.getByText(/public chain history/)).toBeInTheDocument();
    expect(
      screen.queryByText(/private@example|Secret person/),
    ).not.toBeInTheDocument();
    mocks.auth = {
      isAuthenticated: false,
      accountInfo: { stakeKeyBech32: address },
    };
    rerender(
      <VoterFrame voterId={address}>
        <Overview />
      </VoterFrame>,
    );
    expect(
      screen.queryByText('This is your voter page.'),
    ).not.toBeInTheDocument();
  });
});

const agent = createAgent();
it('excludes both voter tabs through shared server metadata', async () => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ locale: 'en', voterId: address }),
  });
  expect(metadata.robots).toEqual({ index: false, follow: true });
});
it('validates stake identities and accepts the existing hex deep link format', () => {
  const decoded = bech32.fromWords(bech32.decode(address, 128).words);
  expect(normalizeStakeAddress(Buffer.from(decoded).toString('hex'))).toBe(
    address,
  );
  expect(normalizeStakeAddress('not-an-address')).toBeNull();
  expect(normalizeStakeAddress('ab'.repeat(29))).toBeNull();
});
it('exposes named actions to UI SDK agents and preserves semantics', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const { container } = show();
  const entries = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  for (const entry of entries) expect(entry.label).toBeTruthy();
  expect(entries.map((entry) => entry.label)).toContain('Copy stake address');
  let result: Awaited<ReturnType<typeof agent.act>>;
  await act(async () => {
    result = await agent.act({
      steps: [{ ref: 'Copy stake address', action: 'press' }],
    });
  });
  expect(result!.ok).toBe(true);
  expect(writeText).toHaveBeenCalledWith(address);
  expect(screen.getByText('Stake address copied.')).toHaveAttribute(
    'role',
    'status',
  );
  await expectNoAxeViolations(container);
});

it('retains the active locale route when visiting a legacy hex stake link', () => {
  const hex = Buffer.from(
    bech32.fromWords(bech32.decode(address, 128).words),
  ).toString('hex');
  mocks.query = {
    voterData: data(),
    isVoterDataLoading: false,
    fetchError: null,
    refetch: vi.fn(),
    isFetching: false,
  };
  mocks.auth = { isAuthenticated: false, accountInfo: null };
  mocks.path = `/de/voters/${hex}`;
  renderUi(
    <VoterFrame voterId={hex}>
      <Overview />
    </VoterFrame>,
    'de',
  );
  expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(screen.getByRole('link', { name: 'Impact' })).toHaveAttribute(
    'href',
    `/de/voters/${hex}/impact`,
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute(
    'aria-label',
    address,
  );
});

describe('ADA Handles on the voter page', () => {
  // Lookups are only sent for the configured network, Preview under test.
  const voter = bech32.encode(
    'stake_test',
    bech32.toWords(new Uint8Array(29).fill(224)),
    128,
  );
  const named = `drep1${'q'.repeat(53)}`;
  const unnamed = `drep1${'z'.repeat(53)}`;
  const checkedAt = '2026-12-18T10:00:00.000Z';
  const found = (handle: string, kind = 'handle') => ({
    handle,
    kind,
    checkedAt,
  });
  const request = vi.fn();
  const writeText = vi.fn().mockResolvedValue(undefined);
  function answer(results: Record<string, unknown>) {
    return Response.json({ results, pending: [] });
  }
  function page() {
    const value = data();
    value.address = voter;
    value.stake_address = voter;
    value.current_delegation = {
      kind: 'drep',
      drep_id: named,
      source: 'blockfrost',
    };
    value.delegationHistory = [
      { ...value.delegationHistory[1], drep_id: unnamed, is_current: false },
      {
        ...value.delegationHistory[1],
        drep_id: named,
        drep_name: 'Ada Lovelace',
      },
    ];
    mocks.query = {
      voterData: value,
      isVoterDataLoading: false,
      fetchError: null,
      refetch: vi.fn(),
      isFetching: false,
    };
    mocks.path = `/en/voters/${voter}`;
    const ui = () => (
      <VoterFrame voterId={voter}>
        <Overview />
      </VoterFrame>
    );
    return { ui, view: renderUi(ui(), 'en') };
  }
  function expectUsableIdentity() {
    expect(
      screen.getByRole('heading', { level: 1, name: voter }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Copy stake address' }));
    expect(writeText).toHaveBeenLastCalledWith(voter);
  }
  const before = (first: Element, second: Element) =>
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

  beforeEach(() => {
    resetVisibleAdaHandleCache();
    mocks.showHandles = true;
    mocks.session = null;
    mocks.auth = { isAuthenticated: false, accountInfo: null };
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    vi.stubGlobal('fetch', request.mockReset());
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private callback: (entries: unknown[]) => void) {}
        observe(target: Element) {
          this.callback([{ target, isIntersecting: true }]);
        }
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('adds the voter handle with About ADA Handles and names delegation targets, keeping every address', async () => {
    request.mockResolvedValue(
      answer({
        [voter]: found('hopper'),
        [named]: found('ada@drep', 'drep'),
        [unnamed]: found('bob@drep', 'drep'),
      }),
    );
    page();
    const chip = await screen.findByTitle('$hopper');
    const title = screen.getByRole('heading', { level: 1, name: voter });
    before(screen.getAllByText('Voter')[0], chip);
    before(chip, title);
    expect(chip.closest('a, button, [tabindex]')).toBeNull();
    expectUsableIdentity();

    fireEvent.click(screen.getByRole('button', { name: 'About ADA Handles' }));
    const bubble = await screen.findByRole('dialog', { name: 'ADA Handles' });
    expect(bubble).toHaveTextContent('a handle is not proof of who anyone is');
    expect(bubble).toHaveTextContent(`This address, in full:${voter}`);
    expect(bubble).toHaveTextContent(/Checked .+\. You can hide handles/);
    expect(bubble.querySelector('time')).toHaveAttribute('datetime', checkedAt);

    const target = screen.getByRole('region', { name: 'Delegates to' });
    const name = within(target).getByRole('link', { name: 'Ada Lovelace' });
    expect(name.getAttribute('href')).toContain(`/en/dreps/${named}`);
    before(name, within(target).getByTitle('$ada@drep'));
    const history = screen.getByRole('table');
    const idLink = within(history).getByRole('link', {
      name: new RegExp(unnamed),
    });
    expect(idLink.getAttribute('href')).toContain(`/en/dreps/${unnamed}`);
    before(within(history).getByTitle('$bob@drep'), idLink);
    expect(screen.queryByText('No name provided')).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Hide', false],
    ['a missing handle', true],
  ])('keeps the heading and copy usable with %s', async (_case, shown) => {
    mocks.showHandles = shown;
    request.mockResolvedValue(
      answer({ [voter]: null, [named]: null, [unnamed]: null }),
    );
    page();
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(request).toHaveBeenCalledTimes(shown ? 1 : 0);
    expect(screen.queryByText(/^ADA Handle \$/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'About ADA Handles' }),
    ).toBeNull();
    expectUsableIdentity();
    expect(
      screen
        .getAllByRole('link', { name: 'Ada Lovelace' })[0]
        .getAttribute('href'),
    ).toContain(`/en/dreps/${named}`);
  });

  it('ignores a lookup answered after the wallet was switched', async () => {
    let finishFirst!: (response: Response) => void;
    request
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => (finishFirst = resolve)),
      )
      .mockResolvedValue(answer({ [voter]: found('second') }));
    mocks.session = 1;
    const { ui, view } = page();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));

    mocks.session = 2;
    view.rerender(ui());
    expect(await screen.findByTitle('$second')).toBeVisible();
    await act(async () => finishFirst(answer({ [voter]: found('hopper') })));
    expect(screen.queryByTitle('$hopper')).toBeNull();
    expect(screen.getByTitle('$second')).toBeVisible();
    expectUsableIdentity();
  });
});
