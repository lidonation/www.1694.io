'use client';
import { bech32 } from 'bech32';
import { NextIntlClientProvider } from 'next-intl';
import { NoteListCard } from '@/components/dreps/notes/NoteListCard';
import { noteCard } from '@/tests/fixtures/profileNotes';
import messages from '../../../../../messages/en.json';

const id = bech32.encode(
  'drep',
  bech32.toWords(new Uint8Array(28).fill(1)),
  200,
);
export default function HandleLayoutFixture() {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <div className="p-space-4 max-w-[30rem]">
        <NoteListCard
          note={noteCard(1)}
          href="/note"
          authorIdentity={{ id, name: id, href: '/profile' }}
        />
        <p data-after>Next content</p>
      </div>
    </NextIntlClientProvider>
  );
}
