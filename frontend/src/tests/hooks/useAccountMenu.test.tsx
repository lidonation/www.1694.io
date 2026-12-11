import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  AccountMenuProvider,
  useAccountMenu,
} from '@/context/accountMenuContext';

const state = vi.hoisted(() => ({
  connected: true,
  address: 'stake1first',
  drepId: 'own',
  provider: 'hot_wallet',
  claims: [{ claimedDRepBech32: 'one' }, { claimedDRepBech32: 'two' }],
  loading: false,
  error: null as Error | null,
  ownership: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      stakeKeyBech32: state.address,
      dRepIdBech32: state.drepId,
    },
    activeWallet: state.provider,
  }),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: () => ({
    claimedProfiles: state.claims,
    isClaimedProfilesLoading: state.loading,
    fetchError: state.error,
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: (id: string) => {
    state.ownership(id);
    return {
      state: 'owner-claimed',
      isOwner: true,
      address: state.address,
      retry: vi.fn(),
    };
  },
}));
vi.mock('@/lib', () => ({
  getItemFromLocalStorage: () => 'eternl',
  WALLET_LS_KEY: 'wallet',
}));

beforeEach(() => {
  Object.assign(state, {
    connected: true,
    address: 'stake1first',
    drepId: 'own',
    provider: 'hot_wallet',
    loading: false,
    error: null,
    claims: [{ claimedDRepBech32: 'one' }, { claimedDRepBech32: 'two' }],
  });
  state.ownership.mockClear();
  Object.assign(window, { cardano: { eternl: { name: 'Eternl' } } });
});

test('selection changes the shared ownership target, not the authenticated account', () => {
  const { result } = renderHook(() => useAccountMenu(), {
    wrapper: AccountMenuProvider,
  });
  expect(result.current.profileId).toBe('one');
  expect(result.current.walletName).toBe('Eternl');
  act(() => result.current.selectProfile('two'));
  expect(result.current.profileId).toBe('two');
  expect(state.ownership).toHaveBeenLastCalledWith('two');
  expect(result.current.voterId).toBe('own');
  act(() => result.current.selectProfile('unclaimed'));
  expect(result.current.profileId).toBe('two');
});

test('selection is discarded on signout, account change and removal from claims', () => {
  const { result, rerender } = renderHook(() => useAccountMenu(), {
    wrapper: AccountMenuProvider,
  });
  act(() => result.current.selectProfile('two'));
  state.address = 'stake1second';
  rerender();
  expect(result.current.profileId).toBe('one');
  act(() => result.current.selectProfile('two'));
  state.connected = false;
  rerender();
  expect(result.current.profiles).toEqual([]);
  expect(result.current.profileId).toBe('');
  state.connected = true;
  rerender();
  expect(result.current.profileId).toBe('one');
  act(() => result.current.selectProfile('two'));
  state.claims = [{ claimedDRepBech32: 'one' }];
  rerender();
  expect(result.current.profileId).toBe('one');
});

test('stale/error claims never supply profile choices; login file has no wallet name', () => {
  const { result, rerender } = renderHook(() => useAccountMenu(), {
    wrapper: AccountMenuProvider,
  });
  state.loading = true;
  rerender();
  expect(result.current.profiles).toEqual([]);
  state.loading = false;
  state.error = new Error('offline');
  rerender();
  expect(result.current.profiles).toEqual([]);
  state.provider = 'cardano_signer';
  rerender();
  expect(result.current.loginFile).toBe(true);
  expect(result.current.walletName).toBe('');
});

test('does not offer a claim while session claims are unavailable', () => {
  state.drepId = '';
  state.claims = [];
  state.loading = true;
  const { result, rerender } = renderHook(() => useAccountMenu(), {
    wrapper: AccountMenuProvider,
  });
  expect(result.current.canClaimProfile).toBe(false);
  state.loading = false;
  state.error = new Error('offline');
  rerender();
  expect(result.current.canClaimProfile).toBe(false);
});

test('multiple signatures for one claimed DRep do not create duplicate radio values', () => {
  state.claims = [{ claimedDRepBech32: 'one' }, { claimedDRepBech32: 'one' }];
  const { result } = renderHook(() => useAccountMenu(), {
    wrapper: AccountMenuProvider,
  });
  expect(result.current.profiles).toHaveLength(1);
});
