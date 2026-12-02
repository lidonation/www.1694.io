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
type Props = { params: NoteRouteParams };
export async function generateMetadata({ params }: Props) {
  const { locale, drepid, noteid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadNoteDetailPage(drepid, noteid);
  return noteDetailMetadata(locale, drepid, noteid, result.opening);
}
export default async function NoteDetailPage({ params }: Props) {
  const { locale, drepid, noteid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadNoteDetailPage(drepid, noteid);
  return (
    <ScopedMessagesProvider
      messages={{ noteDetail, noteResponses, profileNotes }}
    >
      <NotePublishBanner noteId={noteid} />
      <NoteDetail noteId={noteid} {...result} />
    </ScopedMessagesProvider>
  );
}
