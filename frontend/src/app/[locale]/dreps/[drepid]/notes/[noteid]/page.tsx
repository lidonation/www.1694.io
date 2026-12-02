import { globalNotesReturnHref } from '@/lib/globalNotesNavigation';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { NotePublishBanner } from '@/components/dreps/notes/NotePublishBanner';
import { NoteDetail } from '@/components/dreps/notes/NoteDetail';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import {
  loadNoteDetailPage,
  noteDetailMetadata,
  type NoteRouteParams,
} from '@/lib/noteDetailPage';
import profileNotes from '../../../../../../../messages/profile-notes.en.json';
import noteDetail from '../../../../../../../messages/note-detail.en.json';
import noteResponses from '../../../../../../../messages/note-responses.en.json';
export const dynamic = 'force-dynamic';
type Props = {
  params: NoteRouteParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params }: Props) {
  const { locale, drepid, noteid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadNoteDetailPage(drepid, noteid);
  return noteDetailMetadata(locale, drepid, noteid, result.opening);
}
export default async function NoteDetailPage({ params, searchParams }: Props) {
  const { locale, drepid, noteid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadNoteDetailPage(drepid, noteid);
  const values = await searchParams;
  const query = new URLSearchParams();
  for (const key of ['notesFrom', 'notesPage', 'network']) {
    const value = values[key];
    if (typeof value === 'string') query.set(key, value);
  }
  const returnHref = globalNotesReturnHref(
    query.toString(),
    `/dreps/${encodeURIComponent(drepid)}/notes`,
  );
  return (
    <ScopedMessagesProvider
      messages={{ noteDetail, noteResponses, profileNotes }}
    >
      <NotePublishBanner noteId={noteid} />
      <NoteDetail noteId={noteid} {...result} returnHref={returnHref} />
    </ScopedMessagesProvider>
  );
}
