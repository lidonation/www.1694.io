import { screen, fireEvent } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import ProfileLayout from '@/app/[locale]/dreps/[drepid]/layout';
import NewProfilePage from '@/app/[locale]/dreps/workflow/profile/new/page';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
  setUserInfo: vi.fn(),
  openModal: vi.fn(),
  retry: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: vi.fn(() => ({
    state: m.state,
    isOwner: m.state.startsWith('owner-'),
    address: 'addr_current',
    retry: m.retry,
  })),
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { LOGIN: 'login', ACTION: 'action' },
  useWallet: () => ({ setUserInfo: m.setUserInfo }),
  useModals: () => ({ openModal: m.openModal, closeModal: vi.fn() }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ drepid: 'target' }),
  usePathname: () => '/en/dreps/workflow/profile/new',
  useSearchParams: () => new URLSearchParams('drep=target'),
  useRouter: () => ({ replace: m.replace, push: vi.fn() }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: { drep_id: 42 } }),
}));
vi.mock('@/components/atoms/DrepProfileBar', () => ({
  default: () => <aside>Owner actions</aside>,
}));
vi.mock('@/components/atoms/DrepTabGroup', () => ({ default: () => null }));
vi.mock('@/components/molecules/BreadCrumbs', () => ({ default: () => null }));
vi.mock('@/components/organisms/NewProfile', () => ({
  default: () => <form aria-label="Claim details" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test.each([
  'owner-claimed',
  'owner-unclaimed',
  'not-owner',
  'checking',
  'unavailable',
  'visitor',
] as const)(
  'profile layout uses %s without guessing from claimed-profile context',
  (state) => {
    m.state = state;
    renderUi(
      <ProfileLayout>
        <p>Public profile</p>
      </ProfileLayout>,
    );
    expect(screen.getByText('Public profile')).toBeVisible();
    expect(!!screen.queryByText('Owner actions')).toBe(
      state === 'owner-claimed',
    );
  },
);

test('new-profile route admits only a verified owner, then redirects an already claimed owner', () => {
  m.state = 'owner-unclaimed';
  const view = renderUi(<NewProfilePage />);
  expect(
    screen.getByRole('form', { name: 'Claim details' }),
  ).toBeInTheDocument();
  expect(m.setUserInfo).toHaveBeenCalledWith(
    expect.objectContaining({
      dRepClaimInfo: {
        dRepIDToClaimBech32: 'target',
        isCurrentOwnerOfDRepToClaim: true,
      },
    }),
  );
  view.unmount();
  m.state = 'owner-claimed';
  renderUi(<NewProfilePage />);
  expect(m.replace).toHaveBeenCalledWith(
    '/dreps/workflow/profile/update/step1',
  );
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});

test.each(['not-owner', 'checking', 'unavailable', 'visitor'] as const)(
  'new-profile route has no claim form in %s',
  (state) => {
    m.state = state;
    renderUi(<NewProfilePage />);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.setUserInfo).toHaveBeenCalledWith({
      dRepClaimInfo: {
        dRepIDToClaimBech32: 'target',
        isCurrentOwnerOfDRepToClaim: false,
      },
    });
    if (state === 'visitor') {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(m.openModal).toHaveBeenCalledWith('login');
    }
  },
);
