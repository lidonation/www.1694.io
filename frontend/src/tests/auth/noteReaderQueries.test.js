import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { useGetNotesQuery } from '@/hooks/useGetNotesQuery';
import { useGetSingleNoteQuery } from '@/hooks/useGetSingleNoteQuery';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { getNotes } from '@/services/requests/getNotes';
import { getSingleNote } from '@/services/requests/getSingleNote';

jest.mock('@/context/authContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/context/globalContext', () => ({ useWallet: jest.fn() }));
jest.mock('@/services/requests/getNotes', () => ({ getNotes: jest.fn() }));
jest.mock('@/services/requests/getSingleNote', () => ({
  getSingleNote: jest.fn(),
}));
const setReader = (stakeKey, authenticated = true) => {
  useAuth.mockReturnValue({
    isAuthenticated: authenticated,
    accountInfo: { stakeKeyBech32: stakeKey },
  });
  // Keep wallet state unchanged to expose session-only transitions.
  useWallet.mockReturnValue({
    wallet: { stakeKey: 'wallet', stakeKeyBech32: 'wallet-bech32' },
  });
};
let client;
const wrapper = ({ children }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
  });
  jest.clearAllMocks();
  setReader('owner');
});
afterEach(() => client.clear());

it('refetches the feed and single note on sign-out and wallet switch without reusing the last reader data', async () => {
  getNotes.mockResolvedValue(['owner-feed']);
  getSingleNote.mockResolvedValue({ content: 'owner-note' });
  const { result, rerender } = renderHook(
    () => ({ feed: useGetNotesQuery(), note: useGetSingleNoteQuery(1) }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.feed.Notes).toEqual(['owner-feed']),
  );
  await waitFor(() =>
    expect(result.current.note.Note.content).toBe('owner-note'),
  );
  for (const [stakeKey, authenticated] of [
    ['owner', false],
    ['different-wallet', true],
  ]) {
    setReader(stakeKey, authenticated);
    getNotes.mockImplementation(() => new Promise(() => {}));
    getSingleNote.mockImplementation(() => new Promise(() => {}));
    const before = getNotes.mock.calls.length;
    rerender();
    expect(result.current.feed.Notes).toBeUndefined();
    expect(result.current.note.Note).toBeUndefined();
    await waitFor(() => expect(getNotes).toHaveBeenCalledTimes(before + 1));
    expect(getSingleNote).toHaveBeenCalledTimes(before + 1);
  }
});
it('does not retry a note 404 and exposes the not-found state', async () => {
  getSingleNote.mockRejectedValue({
    isAxiosError: true,
    response: { status: 404 },
  });
  const { result } = renderHook(() => useGetSingleNoteQuery(1), { wrapper });
  await waitFor(() => expect(result.current.isNoteNotFound).toBe(true));
  expect(getSingleNote).toHaveBeenCalledTimes(1);
});
