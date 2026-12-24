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
import { NoteReading } from '@/components/dreps/notes/NoteReading';
import noteDetailCatalog from '../../../messages/en.json';
import { noteCard } from '../fixtures/profileNotes';
const noteDetail = noteDetailCatalog.noteDetail;
const profileNotes = noteDetailCatalog.profileNotes;
const owner = vi.hoisted(() => ({
  state: 'owner-claimed',
  votes: vi.fn(async () => ({ data: [], totalPages: 1 })),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ locale: 'en' }),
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
    <NextIntlClientProvider
      locale="en"
      messages={{ ...noteDetailCatalog, profileNotes }}
    >
      <NoteList entries={[{ note: noteCard(7), href: '/note/7' }]} />
    </NextIntlClientProvider>,
  );
  expect(
    screen.queryByRole('link', { name: 'Edit note' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /vote rationale/ }),
  ).not.toBeInTheDocument();
});
test('the detail management panel opens the existing Choose a vote dialog and returns focus on close', async () => {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{ ...noteDetailCatalog, profileNotes }}
    >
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
  expect(screen.getByRole('link', { name: 'Edit note' })).toHaveAttribute(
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
  expect(
    await screen.findByText(noteDetailCatalog.noteRationale.noVotes),
  ).toBeVisible();
  fireEvent.click(screen.getByText('Close', { selector: 'button > span' }));
  await waitFor(() => expect(entry).toHaveFocus());
});

test('only the owner gets the audience shortcut, which targets the sharing choice', () => {
  const view = render(
    <NextIntlClientProvider
      locale="en"
      messages={{ ...noteDetailCatalog, profileNotes }}
    >
      <NoteOwnerActions
        audience
        drepId="drep1author"
        noteId={7}
        title="Treasury"
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('link', { name: 'Change who can read it' }),
  ).toHaveAttribute('href', '/en/dreps/workflow/notes/7/update?focus=sharing');
  owner.state = 'visitor';
  view.rerender(
    <NextIntlClientProvider
      locale="en"
      messages={{ ...noteDetailCatalog, profileNotes }}
    >
      <NoteOwnerActions
        audience
        drepId="drep1author"
        noteId={7}
        title="Treasury"
      />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  owner.state = 'owner-claimed';
});
test('private-note rationale control warns that the rationale is public but the note stays private', () => {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{ ...noteDetailCatalog, profileNotes }}
    >
      <NoteOwnerActions
        panel
        sharing="myself"
        drepId="drep1author"
        noteId={7}
        title="Treasury"
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByText(/even when it is made from a note only you can see/),
  ).toBeVisible();
});
test('the reading page offers one rationale chooser; the phone header copy is Edit only', () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{ ...noteDetailCatalog, profileNotes, noteDetail }}
    >
      <NoteReading
        author={{ id: 'drep1author', profileId: 7, name: 'Ada Lovelace' }}
        note={{
          id: 8,
          author: { drepId: 7, voterId: 'drep1author' },
          title: 'Treasury',
          content: 'Private reasoning.',
          language: 'en',
          createdAt: '2026-11-20T00:00:00.000Z',
          editedAt: null,
          visibility: 'myself',
          tag: [],
          links: [],
          uploads: [],
        }}
        actions={
          <NoteOwnerActions
            panel
            drepId="drep1author"
            noteId={8}
            title="Treasury"
            sharing="myself"
          />
        }
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getAllByRole('button', { name: 'Use as vote rationale: Treasury' }),
  ).toHaveLength(1);
  expect(screen.getAllByRole('link', { name: 'Edit note' })).toHaveLength(2);
});
