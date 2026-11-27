import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import { renderUi } from '../components/ui/helpers';

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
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
  useGlobalNotifications: () => ({ addSuccessAlert: vi.fn() }),
}));
vi.mock('@/hooks', () => ({ useScreenDimension: () => ({ isMobile: false }) }));
vi.mock('@/hooks/useGetDRepMetadataQuery', () => ({
  useGetDRepMetadataQuery: () => ({ isMetadataLoading: false }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({}),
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
