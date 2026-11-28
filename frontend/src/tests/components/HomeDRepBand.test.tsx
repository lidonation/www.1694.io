import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { HomeDRepBand } from '@/components/home/HomeDRepBand';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
const s = vi.hoisted(() => ({
  connected: false,
  owner: false,
  ownershipLoading: false,
  ownershipError: false,
  loading: false,
  error: false,
  delegate: 'drep1delegate' as string | null,
  active: true,
  retired: false,
  setUser: vi.fn(),
  local: vi.fn(),
  lookup: vi.fn(),
  ownershipArgs: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: s.connected,
      dRepIdBech32: 'drep1wallet',
      stakeKey: 'raw-stake',
      stakeKeyBech32: 'stake1wallet',
    },
    user: { dRepProfilesClaimed: [{ claimedDRepBech32: 'drep1owner' }] },
    setUserInfo: s.setUser,
  }),
}));
vi.mock('@/lib', () => ({ setItemToLocalStorage: s.local }));
vi.mock('@/hooks/useGetOwnership', () => ({
  useGetOwnership: (args: unknown) => {
    s.ownershipArgs(args);
    return {
      ownership: { result: s.owner },
      isOwnershipLoading: s.ownershipLoading,
      isError: s.ownershipError,
    };
  },
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({
    currentDelegation: s.delegate ? { drep_view: s.delegate } : null,
    isCurrentDelegationLoading: s.loading,
    isCurrentDelegationError: s.error,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: (id: string) => {
    s.lookup(id);
    return {
      dRep: { drep_name: 'Ada Lovelace', active: s.active, retired: s.retired },
    };
  },
}));
beforeEach(() => {
  setDraftOwner('stake1wallet', 1);
  vi.clearAllMocks();
  Object.assign(s, {
    connected: false,
    owner: false,
    ownershipLoading: false,
    ownershipError: false,
    loading: false,
    error: false,
    delegate: 'drep1delegate',
    active: true,
    retired: false,
  });
});
test('visitor shows only the claim variant and disables ownership lookup', () => {
  renderUi(<HomeDRepBand />);
  expect(screen.getAllByRole('region')).toHaveLength(1);
  expect(
    screen.getByRole('heading', { name: 'Are you a DRep?' }),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Claim your profile' }),
  ).toHaveAttribute('href', '/dreps/list');
  expect(screen.queryByText('Edit your profile')).toBeNull();
  expect(s.ownershipArgs).toHaveBeenCalledWith({ drepId: '', voterId: '' });
});
test('delegator shows the destination and two secondary actions, not owner or visitor', async () => {
  s.connected = true;
  const { container } = renderUi(<HomeDRepBand />);
  expect(screen.getByText('Delegating')).toBeVisible();
  expect(screen.getByText('Ada Lovelace')).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'View their timeline' }),
  ).toHaveAttribute('href', '/dreps/drep1delegate/timeline');
  expect(screen.getByRole('link', { name: 'Change DRep' })).toHaveAttribute(
    'href',
    '/dreps/list',
  );
  expect(screen.queryByText('Claim your profile')).toBeNull();
  await expectNoAxeViolations(container);
});
test.each([false, true])(
  'verified owner takes precedence over delegation, retired=%s',
  (retired) => {
    s.connected = s.owner = true;
    s.retired = retired;
    renderUi(<HomeDRepBand />);
    expect(screen.getByText(retired ? 'Retired' : 'Active')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
      'href',
      '/dreps/workflow/notes/new',
    );
    fireEvent.click(screen.getByRole('link', { name: 'Edit your profile' }));
    expect(s.setUser).toHaveBeenCalledWith({
      dRepClaimInfo: { dRepIDToClaimBech32: 'drep1owner' },
    });
    // Starting an edit creates no draft: only Save draft writes one.
    expect(s.local).not.toHaveBeenCalled();
    expect(screen.queryByText('Delegating')).toBeNull();
    expect(screen.queryByText('Claim your profile')).toBeNull();
    expect(s.lookup).toHaveBeenCalledWith('drep1owner');
  },
);
test.each(['ownershipLoading', 'ownershipError'] as const)(
  'does not expose owner actions when %s',
  (key) => {
    s.connected = s.owner = true;
    s[key] = true;
    renderUi(<HomeDRepBand />);
    expect(screen.queryByText('Edit your profile')).toBeNull();
  },
);
test.each([
  'loading',
  'error',
  'none',
  'drep_always_abstain',
  'drep_always_no_confidence',
])('handles %s without an invented timeline', (state) => {
  s.connected = true;
  if (state === 'loading') s.loading = true;
  else if (state === 'error') s.error = true;
  else s.delegate = state === 'none' ? null : state;
  renderUi(<HomeDRepBand />);
  expect(screen.queryByText('View their timeline')).toBeNull();
  expect(
    within(screen.getByRole('region')).getByRole('link', {
      name: 'Change DRep',
    }),
  ).toBeVisible();
  if (state.startsWith('drep_'))
    expect(s.lookup).toHaveBeenCalledWith(undefined);
});
