import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { bech32 } from 'bech32';
import { beforeEach, expect, test, vi } from 'vitest';
import { DRepClaimAfterLogin } from '@/components/ownership/DRepClaimAfterLogin';
import { useSessionDrepClaim } from '@/hooks/useSessionDrepClaim';
import messages from '../../../messages/en.json';

const state = vi.hoisted(() => ({
  signedIn: false,
  modalOpen: true,
  intent: null as { kind: string; drepId: string } | null,
  role: 'drep',
  claimed: false,
  get: vi.fn(),
  post: vi.fn(),
  success: vi.fn(),
}));
const drepId = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 3)));
const alias = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${'03'.repeat(28)}`, 'hex')),
);
const expiry = new Date(Date.now() + 60_000).toISOString();
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.signedIn,
    pendingIntent: state.intent,
    takeIntent: () => {
      const intent = state.intent;
      state.intent = null;
      return intent;
    },
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useModals: () => ({ loginModal: { isOpen: state.modalOpen } }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: state.success,
    addErrorAlert: vi.fn(),
  }),
}));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  governanceSessionKey: ['governance-session'],
  useGovernanceSession: () => ({
    data: { role: state.role, credential: alias, expiresAt: expiry },
  }),
}));
vi.mock('@/services/axiosInstance', () => ({
  default: { get: state.get, post: state.post },
}));
let client: QueryClient;
function wrap(children: React.ReactNode) {
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={messages}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    signedIn: false,
    modalOpen: true,
    intent: null,
    role: 'drep',
    claimed: false,
  });
  state.get.mockImplementation(async () => ({
    data: { drepId, claimed: state.claimed },
  }));
  state.post.mockResolvedValue({});
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

test('only a same-DRep, unclaimed profile is eligible, including ID aliases', async () => {
  function Probe({ id }: { id: string }) {
    const { canClaim } = useSessionDrepClaim(true, id);
    return canClaim ? 'Claim my profile' : 'Not available';
  }
  const view = render(wrap(<Probe id="another-profile" />));
  expect(view.queryByText('Claim my profile')).toBeNull();
  expect(state.get).not.toHaveBeenCalled();
  view.rerender(wrap(<Probe id={drepId} />));
  expect(await view.findByText('Claim my profile')).toBeVisible();
  state.role = 'stakeholder';
  view.rerender(wrap(<Probe id={drepId} />));
  expect(view.queryByText('Claim my profile')).toBeNull();
  state.role = 'drep';
  state.claimed = true;
  await client.invalidateQueries({ queryKey: ['session-drep-claim'] });
  view.rerender(wrap(<Probe id={drepId} />));
  await waitFor(() => expect(view.queryByText('Claim my profile')).toBeNull());
});

test('only an explicit link intent claims after stake sign-in, using no signing endpoint', async () => {
  const show = () => wrap(<DRepClaimAfterLogin />);
  const view = render(show());
  state.intent = { kind: 'link-drep', drepId };
  state.signedIn = true;
  view.rerender(show());
  expect(state.post).not.toHaveBeenCalled();
  state.modalOpen = false;
  view.rerender(show());
  await waitFor(() => expect(state.success).toHaveBeenCalled());
  expect(state.post.mock.calls).toEqual([['/dreps/session-claim', { drepId }]]);
  view.rerender(show());
  expect(state.post).toHaveBeenCalledTimes(1);
});
