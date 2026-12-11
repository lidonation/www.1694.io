import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { verifyOwnership } from '@/services/requests/verifyOwnership';
import { getVoterClaimedProfiles } from '@/services/requests/getVoterClaimedProfiles';
import { bech32 } from 'bech32';
import type { ReactNode } from 'react';

const auth = vi.hoisted(() => ({
  isAuthenticated: true,
  isAuthenticating: false,
  accountInfo: { addressBech32: 'addr_alice', dRepInfo: { dRepIdBech32: '' } },
}));
vi.mock('@/context/authContext', () => ({ useAuth: () => auth }));
vi.mock('@/services/requests/verifyOwnership', () => ({
  verifyOwnership: vi.fn(),
}));
vi.mock('@/services/requests/getVoterClaimedProfiles', () => ({
  getVoterClaimedProfiles: vi.fn(),
}));
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const drep = (hex: string) =>
  bech32.encode('drep', bech32.toWords(Buffer.from(hex, 'hex')));
const alice = drep('ab'.repeat(28));
const bob = drep('cd'.repeat(28));
const target129 = drep('22' + 'ab'.repeat(28));
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
afterEach(() => {
  client.clear();
  vi.resetAllMocks();
});

test('normalizes CIP-129 and excludes the previous wallet’s cached ownership and claims immediately on switch/logout', async () => {
  Object.assign(auth, { isAuthenticated: true, isAuthenticating: false });
  auth.accountInfo.dRepInfo.dRepIdBech32 = alice;
  vi.mocked(verifyOwnership).mockImplementation(async ({ voterId }) => ({
    result: voterId === alice,
    message: 'checked',
    signatures: [],
  }));
  vi.mocked(getVoterClaimedProfiles).mockResolvedValue([
    { claimedDRepBech32: alice },
  ] as never);
  const { result, rerender } = renderHook(
    () => useProfileOwnership(target129),
    { wrapper },
  );
  await waitFor(() => expect(result.current.state).toBe('owner-claimed'));
  expect(verifyOwnership).toHaveBeenCalledWith({
    drepId: alice,
    voterId: alice,
  });
  act(() => {
    auth.accountInfo.dRepInfo.dRepIdBech32 = bob;
    auth.accountInfo.addressBech32 = 'addr_bob';
  });
  rerender();
  expect(result.current.isOwner).toBe(false);
  expect(result.current.address).toBe('addr_bob');
  await waitFor(() => expect(result.current.state).toBe('not-owner'));
  auth.isAuthenticated = false;
  rerender();
  expect(result.current.state).toBe('visitor');
  expect(result.current.isOwner).toBe(false);
});
