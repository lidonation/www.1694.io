'use client';
import { useSearchParams } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { NoteReading } from '@/components/dreps/notes/NoteReading';
import { NoteComposer } from '@/components/dreps/notes/NoteComposer';
import { ProfileNotesTab } from '@/components/dreps/notes/ProfileNotesTab';
import common from '../../../../../messages/en.json';
import noteDetail from '../../../../../messages/note-detail.en.json';
import noteResponses from '../../../../../messages/note-responses.en.json';
import noteComposer from '../../../../../messages/note-composer.en.json';
import profileNotes from '../../../../../messages/profile-notes.en.json';

const author = { id: 'drep_author', profileId: 7, name: 'Ada Lovelace' };
const note = {
  id: 8,
  author: { drepId: 7, voterId: author.id },
  title: 'A note about governance',
  content:
    'This note stays in its reading column.\n\n[Source](https://example.org/report)',
  visibility: 'everyone' as const,
  createdAt: '2026-11-20T00:00:00.000Z',
  editedAt: null,
  uploads: [],
  tag: ['Governance'],
  links: [],
};
function FixtureBody() {
  const { isAuthenticated } = useAuth();
  const search = useSearchParams();
  const mode = search.get('mode');
  if (!isAuthenticated) return null;
  let heading = 'Notes';
  if (mode === 'edit') heading = 'Edit note';
  else if (mode === 'editor') heading = 'Write a note';
  let content = (
    <ProfileNotesTab
      drepId={author.id}
      profileId={7}
      author={author.name}
      opening={null}
    />
  );
  if (mode === 'note')
    content = (
      <NoteReading
        author={author}
        note={{
          ...note,
          visibility: search.has('private') ? 'myself' : 'everyone',
        }}
      />
    );
  else if (mode === 'editor' || mode === 'edit')
    content = (
      <NoteComposer
        targetId={author.id}
        edit={
          mode === 'edit'
            ? {
                ...note,
                comments: [],
                version: 1,
                publishedAt: note.createdAt,
              }
            : undefined
        }
      />
    );
  return (
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={{
        ...common,
        noteDetail,
        noteResponses,
        noteComposer,
        profileNotes,
      }}
    >
      <div data-wide-fixture className="text-text-primary min-h-screen py-6">
        {mode !== 'note' && <h1 className="type-title-xl mb-6">{heading}</h1>}
        {content}
      </div>
    </NextIntlClientProvider>
  );
}
export default function WideNotesFixture() {
  return <FixtureBody />;
}
