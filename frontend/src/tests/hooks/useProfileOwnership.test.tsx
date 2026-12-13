import { renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';

const mocks = vi.hoisted(() => ({
  auth: {
    isAuthenticated: true,
    isAuthenticating: false,
    accountInfo: {
      addressBech32: 'addr_current',
      dRepInfo: { dRepIdBech32: 'drep_current' },
    },
  },
  ownership: {
    ownership: { result: true },
    isOwnershipLoading: false,
    isOwnershipFetching: false,
    isError: false,
    refetch: vi.fn(),
  },
  claims: {
    claimedProfiles: [],
    isClaimedProfilesLoading: false,
    isClaimedProfilesFetching: false,
    fetchError: null,
    refetch: vi.fn(),
  },
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/hooks/useGetOwnership', () => ({
  useGetOwnership: vi.fn(() => mocks.ownership),
}));
vi.mock('@/hooks/useGetVoterClaimedProfilesQuery', () => ({
  useGetVoterClaimedProfilesQuery: vi.fn(() => mocks.claims),
}));
vi.mock('@/lib', () => ({
  compareDRepIDs: (a: string, b: string) => !!a && a === b,
}));

beforeEach(() => {
  mocks.auth.isAuthenticated = true;
  Object.assign(mocks.auth.accountInfo, { stakeKeyBech32: '' });
  Object.assign(mocks.auth.accountInfo.dRepInfo, {
    dRepIdBech32: 'drep_current',
  });
  mocks.auth.isAuthenticating = false;
  Object.assign(mocks.ownership, {
    ownership: { result: true },
    isOwnershipLoading: false,
    isOwnershipFetching: false,
    isError: false,
  });
  Object.assign(mocks.claims, {
    claimedProfiles: [],
    isClaimedProfilesLoading: false,
    isClaimedProfilesFetching: false,
    fetchError: null,
  });
});

test.each([
  [
    'visitor',
    () => {
      mocks.auth.isAuthenticated = false;
    },
  ],
  [
    'checking',
    () => {
      mocks.ownership.isOwnershipLoading = true;
    },
  ],
  [
    'not-owner',
    () => {
      mocks.ownership.ownership = { result: false };
    },
  ],
  ['owner-unclaimed', () => {}],
  [
    'owner-claimed',
    () => {
      Object.assign(mocks.claims, {
        claimedProfiles: [{ claimedDRepBech32: 'target' }],
      });
    },
  ],
  [
    'unavailable',
    () => {
      mocks.ownership.isError = true;
    },
  ],
] as const)('returns exactly %s', (state, setup) => {
  setup();
  const { result } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe(state);
  expect(result.current.isOwner).toBe(state.startsWith('owner-'));
  expect(result.current.address).toBe(
    mocks.auth.isAuthenticated ? 'addr_current' : '',
  );
});

test('never trusts a cached success during a refetch or session transition', () => {
  mocks.ownership.isOwnershipFetching = true;
  const { result, rerender } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('checking');
  mocks.ownership.isOwnershipFetching = false;
  mocks.auth.isAuthenticating = true;
  rerender();
  expect(result.current.isOwner).toBe(false);
});

test('waits for claims and fails closed when they fail or ownership is malformed', () => {
  mocks.claims.isClaimedProfilesLoading = true;
  const { result, rerender } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('checking');
  Object.assign(mocks.claims, {
    isClaimedProfilesLoading: false,
    fetchError: new Error('offline'),
  });
  rerender();
  expect(result.current.state).toBe('unavailable');
  mocks.claims.fetchError = null;
  Object.assign(mocks.ownership, { ownership: null });
  rerender();
  expect(result.current.state).toBe('unavailable');
});

test('recognizes a session claim without a registered session DRep ID', () => {
  Object.assign(mocks.auth.accountInfo, { stakeKeyBech32: 'stake_current' });
  Object.assign(mocks.auth.accountInfo.dRepInfo, { dRepIdBech32: '' });
  Object.assign(mocks.claims, {
    claimedProfiles: [{ claimedDRepBech32: 'target' }],
  });
  const { result } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('owner-claimed');
});

test('accepts a session-owned profile even when a different DRep is active', () => {
  Object.assign(mocks.auth.accountInfo, { stakeKeyBech32: 'stake_current' });
  Object.assign(mocks.ownership, { ownership: { result: false } });
  Object.assign(mocks.claims, {
    claimedProfiles: [{ claimedDRepBech32: 'target' }],
  });
  const { result } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('owner-claimed');
});

test('does not grant ownership without a session claim', () => {
  Object.assign(mocks.auth.accountInfo, { stakeKeyBech32: 'stake_current' });
  Object.assign(mocks.auth.accountInfo.dRepInfo, { dRepIdBech32: '' });
  const { result, rerender } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('not-owner');
  Object.assign(mocks.claims, { fetchError: new Error('offline') });
  rerender();
  expect(result.current.state).toBe('unavailable');
});

test('retry refreshes both ownership and claimed profiles', async () => {
  const { result } = renderHook(() => useProfileOwnership('target'));
  await result.current.retry();
  expect(mocks.ownership.refetch).toHaveBeenCalledOnce();
  expect(mocks.claims.refetch).toHaveBeenCalledOnce();
});

test('hides cached session-owned controls while an explicit claim recheck is pending', () => {
  Object.assign(mocks.auth.accountInfo, { stakeKeyBech32: 'stake_current' });
  Object.assign(mocks.claims, {
    claimedProfiles: [{ claimedDRepBech32: 'target' }],
  });
  const { result, rerender } = renderHook(() => useProfileOwnership('target'));
  expect(result.current.state).toBe('owner-claimed');
  mocks.claims.isClaimedProfilesFetching = true;
  rerender();
  expect(result.current.state).toBe('checking');
  expect(result.current.isOwner).toBe(false);
  Object.assign(mocks.claims, {
    isClaimedProfilesFetching: false,
    claimedProfiles: [],
  });
  mocks.ownership.ownership = { result: false };
  rerender();
  expect(result.current.state).toBe('not-owner');
});
