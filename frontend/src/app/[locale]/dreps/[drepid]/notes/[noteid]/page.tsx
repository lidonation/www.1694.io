import { globalNotesReturnHref } from '@/lib/globalNotesNavigation';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { profileTabPath } from '@/lib/profileTabs';
import { NotePublishBanner } from '@/components/dreps/notes/NotePublishBanner';
import { NoteDetail } from '@/components/dreps/notes/NoteDetail';
import {
  loadNoteDetailPage,
  noteDetailGraph,
  noteDetailMetadata,
  type NoteRouteParams,
} from '@/lib/noteDetailPage';
export const dynamic = 'force-dynamic';
type Props = {
  params: NoteRouteParams;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params }: Props) {
  const { locale, drepid, noteid } = await params;
  if (!isLocale(locale)) notFound();
  const result = await loadNoteDetailPage(drepid, noteid);
  return noteDetailMetadata(locale, result.author.id, noteid, result.opening);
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
    profileTabPath(result.author.id, 'notes'),
  );
  return (
    <>
      <WebpageJsonLd data={await noteDetailGraph(locale, noteid, result)} />
      <NotePublishBanner noteId={noteid} />
      <NoteDetail noteId={noteid} {...result} returnHref={returnHref} />
    </>
  );
}
