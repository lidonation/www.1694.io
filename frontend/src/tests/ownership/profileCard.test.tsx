import type { SignInIntent } from '@/auth/sessionState';
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: m.push }),
}));
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import { renderUi } from '../components/ui/helpers';

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
  intent: null as SignInIntent | null,
  push: vi.fn(),
  request: vi.fn(),
  take: vi.fn(),
  delegation: {
    currentDelegation: undefined as { drep_view: string } | undefined,
    isCurrentDelegationError: false,
    isCurrentDelegationLoading: false,
  },
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    requestSignIn: m.request,
    pendingIntent: m.intent,
    takeIntent: m.take,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    state: m.state,
    address: 'addr_current',
    retry: vi.fn(),
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { stakeKey: null, isConnected: true },
    setUserInfo: vi.fn(),
  }),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: { LOGIN: 'login' },
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: vi.fn(),
    addErrorAlert: vi.fn(),
  }),
}));
vi.mock('@/hooks', () => ({ useScreenDimension: () => ({ isMobile: false }) }));
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: () => ({ isMetadataLoading: false }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => m.delegation,
}));
vi.mock('@/hooks/useGetDRepParticipationQuery', () => ({
  useGetDRepParticipationQuery: () => ({ isParticipationDataLoading: true }),
}));
vi.mock('@/hooks/useDelegateToDRep', () => ({
  useDelegateTodRep: () => ({ delegate: vi.fn() }),
}));
vi.mock('@/lib/indexedDb', () => ({
  deleteItemFromIndexedDB: vi.fn(),
  getItemFromIndexedDB: vi.fn(),
}));
vi.mock('@/components/atoms/DRepAvatarCard', () => ({ default: () => null }));
vi.mock('@/components/atoms/DRepIdHolder', () => ({ default: () => null }));
vi.mock('@/components/atoms/DRepSocialLinks', () => ({ default: () => null }));
vi.mock('@/components/atoms/MetadataViewer', () => ({ default: () => null }));
vi.mock('@/components/atoms/MetadataEditor', () => ({ default: () => null }));
vi.mock('@/components/atoms/SubmitMetadataModal', () => ({
  default: () => null,
}));
vi.mock('@/components/atoms/DRepMetricCard', () => ({
  AnimatedOdometer: () => null,
}));

const drep = {
  view: 'ab'.repeat(28),
  chain_id: 'ab'.repeat(28),
  drep_id: 42,
  type: 'drep',
  active: true,
};
test.each([
  'owner-claimed',
  'not-owner',
  'checking',
  'unavailable',
  'visitor',
] as const)('profile card gates every editing entry using %s', (state) => {
  m.state = state;
  renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  expect(screen.getAllByText('Voting power').length).toBeGreaterThan(0);
  const editActions = screen.queryAllByRole('button', {
    name: 'Edit Metadata',
  });
  expect(editActions.length).toBe(state === 'owner-claimed' ? 1 : 0);
  const editLinks = screen.queryAllByRole('link', { name: /Edit profile/i });
  expect(editLinks.length > 0).toBe(state === 'owner-claimed');
});

test('sign-in from a profile resumes Claim only after ownership is verified for the same DRep', async () => {
  m.state = 'visitor';
  m.intent = null;
  m.push.mockClear();
  m.take.mockImplementation(() => {
    const i = m.intent;
    m.intent = null;
    return i;
  });
  const view = renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(m.request).toHaveBeenCalledWith({ kind: 'claim', drepId: drep.view });
  m.intent = { kind: 'claim', drepId: drep.view };
  m.state = 'checking';
  view.unmount();
  const checking = renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  expect(m.push).not.toHaveBeenCalled();
  m.state = 'owner-unclaimed';
  checking.unmount();
  renderUi(
    <DynamicDRepProfileCard
      drep={drep as never}
      voterId={drep.view}
      loading={false}
    />,
  );
  await waitFor(() =>
    expect(m.push).toHaveBeenCalledWith(expect.stringContaining(drep.view)),
  );
});

test.each([
  'owner-claimed',
  'owner-unclaimed',
  'not-owner',
  'checking',
  'unavailable',
  'visitor',
] as const)(
  'script and automatic kinds never offer ownership actions for %s',
  (state) => {
    m.state = state;
    m.intent = null;
    for (const type of ['scripted', 'voting_option']) {
      const v = renderUi(
        <DynamicDRepProfileCard
          drep={{ ...drep, type } as never}
          voterId={drep.view}
          loading={false}
        />,
      );
      expect(
        screen.queryByRole('link', { name: /Claim|Edit profile/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', {
          name: /Edit Metadata|Sign in|Login to update/i,
        }),
      ).not.toBeInTheDocument();
      v.unmount();
    }
  },
);

test('malformed optional fields never crash the public profile or silently open a blank editor', () => {
  m.state = 'owner-claimed';
  m.intent = null;
  renderUi(
    <DynamicDRepProfileCard
      drep={
        {
          ...drep,
          metadata: { json_metadata: { body: { custom: null } } },
        } as never
      }
      voterId={drep.view}
      loading={false}
    />,
  );
  expect(screen.getByText('Voting power')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Metadata' }));
  expect(screen.getByText(/No changes were made/)).toBeInTheDocument();
});

test.each(['failed', 'loading'])(
  'does not display Your DRep from stale data during a %s current-delegation lookup',
  (state) => {
    m.state = 'visitor';
    m.intent = null;
    m.delegation = {
      currentDelegation: { drep_view: drep.view },
      isCurrentDelegationError: state === 'failed',
      isCurrentDelegationLoading: state === 'loading',
    };
    renderUi(
      <DynamicDRepProfileCard
        drep={drep as never}
        voterId={drep.view}
        loading={false}
      />,
    );
    expect(screen.queryByText('Your DRep')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delegate' }),
    ).toBeInTheDocument();
    m.delegation = {
      currentDelegation: undefined,
      isCurrentDelegationError: false,
      isCurrentDelegationLoading: false,
    };
  },
);
