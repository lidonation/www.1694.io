import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import { bech32 } from 'bech32';
import Page from '@/app/[locale]/dreps/workflow/profile/new/page';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

const m = vi.hoisted(() => ({
  id: '',
  preparedTarget: '',
  state: 'owner-unclaimed' as ProfileOwnershipState,
  record: null as null | { view: string; retired: boolean; has_script: string },
  loading: false,
  fetching: false,
  error: null as null | { response: { status: number } },
  retry: vi.fn(),
  refetch: vi.fn(),
  setUserInfo: vi.fn(),
  openModal: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  lookup: vi.fn(),
  ownership: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: (id: string) => {
    m.ownership(id);
    return {
      state: m.state,
      isOwner: m.state.startsWith('owner-'),
      address: 'addr_current',
      retry: m.retry,
    };
  },
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: (id: string) => {
    m.lookup(id);
    return {
      dRep: m.record,
      isDRepLoading: m.loading,
      isDRepFetching: m.fetching,
      fetchError: m.error,
      refetch: m.refetch,
    };
  },
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { LOGIN: 'login', ACTION: 'action' },
  useWallet: () => ({
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: m.preparedTarget,
        isCurrentOwnerOfDRepToClaim: true,
      },
    },
    setUserInfo: m.setUserInfo,
  }),
  useModals: () => ({ openModal: m.openModal, closeModal: vi.fn() }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/dreps/workflow/profile/new',
  useSearchParams: () => new URLSearchParams({ drep: m.id }),
  useRouter: () => ({ replace: m.replace, push: m.push }),
}));
vi.mock('@/components/organisms/NewProfile', () => ({
  default: () => <form aria-label="Legacy claim details" />,
}));
const key = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));
const script = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from('23' + '01'.repeat(28), 'hex')),
);

beforeEach(() => {
  vi.clearAllMocks();
  m.id = key;
  m.preparedTarget = key;
  m.state = 'owner-unclaimed';
  m.record = { view: key, retired: false, has_script: 'false' };
  m.loading = false;
  m.fetching = false;
  m.error = null;
});

test.each([
  '',
  'not-an-id',
  'drep_always_abstain',
  'drep_always_no_confidence',
])('rejects %s before any ownership or profile lookup', (id) => {
  m.id = id;
  renderUi(<Page />);
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(m.lookup).not.toHaveBeenCalled();
  expect(m.ownership).not.toHaveBeenCalled();
  expect(m.setUserInfo).not.toHaveBeenCalled();
  expect(m.openModal).not.toHaveBeenCalled();
});

test('recognizes a CIP-129 script header even with a drep prefix', async () => {
  m.id = script;
  const { container } = renderUi(<Page />);
  expect(
    screen.getByRole('heading', { name: 'This profile cannot be claimed' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to profile' })).toHaveAttribute(
    'href',
    `/en/dreps/${script}`,
  );
  expect(m.lookup).not.toHaveBeenCalled();
  expect(m.ownership).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
});

test('server script identity also prevents a form and a redirect', () => {
  m.record!.has_script = 'true';
  m.state = 'owner-claimed';
  renderUi(<Page />);
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(m.replace).not.toHaveBeenCalled();
});

test.each([
  'loading',
  'fetching',
  'failed',
  'missing',
  'wrong-target',
] as const)('fails closed for a %s registration lookup', (state) => {
  if (state === 'loading') m.loading = true;
  if (state === 'fetching') m.fetching = true;
  if (state === 'failed') m.error = { response: { status: 503 } };
  if (state === 'missing') m.record = null;
  if (state === 'wrong-target') m.record!.view = script;
  renderUi(<Page />);
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(m.replace).not.toHaveBeenCalled();
  expect(m.setUserInfo).not.toHaveBeenCalled();
  if (state !== 'loading' && state !== 'fetching') {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(m.refetch).toHaveBeenCalledOnce();
  }
});

test.each(['retired', 'not-found'] as const)(
  'uses the shared not-registered step for %s and never admits a claim',
  async (state) => {
    if (state === 'retired') m.record!.retired = true;
    else {
      m.record = null;
      m.error = { response: { status: 404 } };
    }
    renderUi(<Page />);
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(
      screen.getByRole('dialog', {
        name: 'This wallet is not registered as a DRep',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(m.push).toHaveBeenCalledWith(`/dreps/${key}`);
    expect(m.replace).not.toHaveBeenCalled();
  },
);

test('a claimed registered owner prepares the exact target before opening Edit', async () => {
  m.state = 'owner-claimed';
  renderUi(<Page />);
  await waitFor(() =>
    expect(m.replace).toHaveBeenCalledWith(
      `/dreps/workflow/profile/update/step1?drep=${key}`,
    ),
  );
  expect(m.setUserInfo).toHaveBeenCalledWith(
    expect.objectContaining({
      dRepClaimInfo: {
        dRepIDToClaimBech32: key,
        isCurrentOwnerOfDRepToClaim: true,
      },
    }),
  );
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});

test('registration changing while this URL stays open revokes the legacy form', () => {
  const view = renderUi(<Page />);
  expect(screen.getByRole('form')).toBeInTheDocument();
  m.loading = true;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Page />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});

test('does not mount the legacy editor against a previous context target', () => {
  m.preparedTarget = 'previous-target';
  const view = renderUi(<Page />);
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  m.preparedTarget = key;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Page />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('form')).toBeInTheDocument();
});

test('the unavailable entry exposes named retry and back controls to an agent', () => {
  m.error = { response: { status: 503 } };
  const agent = createAgent();
  renderUi(<Page />);
  expect(screen.getByRole('alert')).toHaveTextContent('We could not check');
  const controls = agent
    .snapshot()
    .filter((entry) => !entry.offPage && entry.component !== 'more');
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) expect(control.label).toBeTruthy();
  expect(controls.map((control) => control.label)).toContain('Try again');
  expect(controls.map((control) => control.label)).toContain('Back to profile');
});

test('a previously claimed retired DRep goes to Edit, not a new-claim registration step', () => {
  m.record!.retired = true;
  m.state = 'owner-claimed';
  renderUi(<Page />);
  expect(m.replace).toHaveBeenCalledWith(
    `/dreps/workflow/profile/update/step1?drep=${key}`,
  );
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});

test('a background refresh of an admitted target keeps the form mounted', () => {
  const view = renderUi(<Page />);
  expect(screen.getByRole('form')).toBeInTheDocument();
  m.fetching = true;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Page />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('form')).toBeInTheDocument();
  m.fetching = false;
  m.record!.retired = true;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Page />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});

test('an ownership lookup failure on a retired DRep offers a retry, not the not-registered step', () => {
  m.record!.retired = true;
  m.state = 'unavailable';
  renderUi(<Page />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(m.retry).toHaveBeenCalledOnce();
});
