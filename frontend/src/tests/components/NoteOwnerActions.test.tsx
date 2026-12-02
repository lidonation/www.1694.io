import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { NoteOwnerActions } from '@/components/dreps/notes/NoteOwnerActions';
import { NoteList } from '@/components/dreps/notes/ProfileNotesTab';
import en from '../../../messages/en.json';
import profileNotes from '../../../messages/profile-notes.en.json';
import { noteCard } from '../fixtures/profileNotes';
const owner = vi.hoisted(() => ({
  state: 'owner-claimed',
  votes: vi.fn(async () => ({ data: [], totalPages: 1 })),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    ...owner,
    isOwner: owner.state === 'owner-claimed',
  }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    accountInfo: { stakeKeyBech32: 'stake_fixture' },
  }),
}));
vi.mock('@/services/requests/getDRepGovActionsVotes', () => ({
  getDRepGovActionsVotes: owner.votes,
}));
afterEach(cleanup);
test('the same card is passive by default even for its owner', () => {
  render(
    <NextIntlClientProvider locale="en" messages={{ ...en, profileNotes }}>
      <NoteList entries={[{ note: noteCard(7), href: '/note/7' }]} />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /vote rationale/ }),
  ).not.toBeInTheDocument();
});
test('the detail management panel opens the existing Choose a vote dialog and returns focus on close', async () => {
  render(
    <NextIntlClientProvider locale="en" messages={{ ...en, profileNotes }}>
      <NoteOwnerActions
        panel
        drepId="drep1author"
        noteId={7}
        title="Treasury"
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('heading', { name: 'Manage this note' }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/notes/7/update',
  );
  const entry = screen.getByRole('button', {
    name: 'Use as vote rationale: Treasury',
  });
  entry.focus();
  fireEvent.click(entry);
  expect(
    await screen.findByRole('dialog', { name: 'Choose a vote' }),
  ).toBeVisible();
  expect(await screen.findByText(en.noteRationale.noVotes)).toBeVisible();
  fireEvent.click(screen.getByText('Close', { selector: 'button' }));
  await waitFor(() => expect(entry).toHaveFocus());
});
