import { screen, fireEvent } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import NewProfilePage from '@/app/[locale]/dreps/workflow/profile/new/page';
import { bech32 } from 'bech32';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

const target = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
  setUserInfo: vi.fn(),
  openModal: vi.fn(),
  retry: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({
    dRep: { view: target, retired: false, has_script: 'false' },
    isDRepLoading: false,
    isDRepFetching: false,
    refetch: vi.fn(),
  }),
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
  useWallet: () => ({
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: target,
        isCurrentOwnerOfDRepToClaim: true,
      },
    },
    setUserInfo: m.setUserInfo,
  }),
  useModals: () => ({ openModal: m.openModal, closeModal: vi.fn() }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ drepid: target }),
  usePathname: () => '/en/dreps/workflow/profile/new',
  useSearchParams: () => new URLSearchParams({ drep: target }),
  useRouter: () => ({ replace: m.replace, push: vi.fn() }),
}));
vi.mock('@/components/molecules/BreadCrumbs', () => ({ default: () => null }));
vi.mock('@/components/organisms/NewProfile', () => ({
  default: () => <form aria-label="Claim details" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

test('new-profile route admits only a verified owner, then redirects an already claimed owner', () => {
  m.state = 'owner-unclaimed';
  const view = renderUi(<NewProfilePage />);
  expect(
    screen.getByRole('form', { name: 'Claim details' }),
  ).toBeInTheDocument();
  expect(m.setUserInfo).toHaveBeenCalledWith(
    expect.objectContaining({
      dRepClaimInfo: {
        dRepIDToClaimBech32: target,
        isCurrentOwnerOfDRepToClaim: true,
      },
    }),
  );
  view.unmount();
  m.state = 'owner-claimed';
  renderUi(<NewProfilePage />);
  expect(m.replace).toHaveBeenCalledWith(
    `/dreps/workflow/profile/update/step1?drep=${target}`,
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
        dRepIDToClaimBech32: target,
        isCurrentOwnerOfDRepToClaim: false,
      },
    });
    if (state === 'visitor') {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(m.openModal).toHaveBeenCalledWith('login');
    }
  },
);
