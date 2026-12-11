import { screen, fireEvent } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import NewProfilePage from '@/app/[locale]/dreps/workflow/profile/new/page';
import { bech32 } from 'bech32';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

const target = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)));

const m = vi.hoisted(() => ({
  state: 'owner-claimed' as ProfileOwnershipState,
  requestSignIn: vi.fn(),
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
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ requestSignIn: m.requestSignIn }),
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

test('new-profile route asks for sign-in before a claim and redirects an already claimed owner', () => {
  m.state = 'owner-unclaimed';
  const view = renderUi(<NewProfilePage />);
  fireEvent.click(screen.getByRole('button', { name: 'Claim profile' }));
  expect(m.requestSignIn).toHaveBeenCalledWith({
    kind: 'claim',
    drepId: target,
  });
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
    expect(screen.queryByRole('button', { name: 'Claim profile' })).toBeNull();
    if (state === 'visitor') {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(m.requestSignIn).toHaveBeenCalledWith({
        kind: 'claim',
        drepId: target,
      });
    }
  },
);
