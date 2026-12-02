import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { bech32 } from 'bech32';
import { afterEach, expect, test, vi } from 'vitest';
import { ProfileNotesTab } from '@/components/dreps/notes/ProfileNotesTab';
import { getProfileNotes } from '@/services/requests/getProfileNotes';
import { verifyOwnership } from '@/services/requests/verifyOwnership';
import { getVoterClaimedProfiles } from '@/services/requests/getVoterClaimedProfiles';
import { notesPage } from '../fixtures/profileNotes';
import en from '../../../messages/en.json';
import profileNotes from '../../../messages/profile-notes.en.json';

const drepId = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
);
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isAuthenticating: false,
    requestSignIn: vi.fn(),
    accountInfo: {
      addressBech32: 'addr_owner',
      dRepInfo: {
        dRepIdBech32: bech32.encode(
          'drep',
          bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
        ),
      },
    },
  }),
}));
vi.mock('@/auth/sessionState', () => ({ sessionGeneration: () => 1 }));
vi.mock('@/components/votes/NoteRationaleEntry', () => ({
  NoteRationaleEntry: () => <button>Use as vote rationale</button>,
}));
vi.mock('@/services/requests/verifyOwnership', () => ({
  verifyOwnership: vi.fn(),
}));
vi.mock('@/services/requests/getVoterClaimedProfiles', () => ({
  getVoterClaimedProfiles: vi.fn(),
}));
vi.mock('@/services/requests/getProfileNotes', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/services/requests/getProfileNotes')
  >()),
  getProfileNotes: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

test('owner cards reuse the settled ownership check instead of refetching it and remounting the list in a loop', async () => {
  vi.mocked(verifyOwnership).mockImplementation(
    () =>
      new Promise((done) =>
        setTimeout(
          () => done({ result: true, message: 'checked', signatures: [] }),
          20,
        ),
      ),
  );
  vi.mocked(getVoterClaimedProfiles).mockResolvedValue([
    { claimedDRepBech32: drepId },
  ] as never);
  const page = notesPage(3, 3, null, 3);
  vi.mocked(getProfileNotes).mockResolvedValue({
    ...page,
    reader: 'owner',
    total: 3,
    sharingCounts: { everyone: 3, delegators: 0, myself: 0 },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={{ ...en, profileNotes }}
      >
        <AppRouterContext.Provider
          value={
            {
              push: vi.fn(),
              replace: vi.fn(),
              refresh: vi.fn(),
              back: vi.fn(),
              forward: vi.fn(),
              prefetch: vi.fn(),
            } as never
          }
        >
          <ProfileNotesTab
            drepId={drepId}
            profileId={7}
            author="Ada"
            opening={{ ...page, loadedPages: 1 }}
          />
        </AppRouterContext.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findAllByRole('link', { name: 'Edit' })).toHaveLength(3);
  await act(() => new Promise((done) => setTimeout(done, 500)));
  expect(screen.getAllByRole('link', { name: 'Edit' })).toHaveLength(3);
  expect(verifyOwnership).toHaveBeenCalledTimes(1);
  expect(vi.mocked(getProfileNotes).mock.calls.length).toBeLessThanOrEqual(2);
});
