import { cache } from 'react';
import type { Metadata } from 'next';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import {
  getNoteDetail,
  isNoteId,
  type NoteDetail,
} from '@/services/requests/getNoteDetail';
import { profileDisplayName } from '@/lib/drepDisplay';
import { noteAuthorFromDRep, type NoteAuthorProfile } from '@/lib/noteAuthor';
import { siteTitle } from '@/lib/brandMetadata';
import { publicCanonical, publicOgMetadata } from '@/lib/publicMetadata';
import { profileTabPath } from '@/lib/profileTabs';
import { createTranslator } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { noteSubject } from '@/lib/noteStructuredData';
import { noteTrail } from '@/lib/pageTrails';
import { pageGraph } from '@/lib/webpageStructuredData';
import type { Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { getOgImageHash } from '@/services/requests/ogImages';

export type NoteRouteParams = Promise<{
  locale: string;
  drepid: string;
  noteid: string;
}>;
export const loadNoteDetailPage = cache(
  async (
    drepid: string,
    noteid: string,
  ): Promise<{ author: NoteAuthorProfile; opening: NoteDetail }> => {
    const fallback: NoteAuthorProfile = {
      id: drepid,
      profileId: null,
      name: profileDisplayName(null, drepid),
    };
    if (!isNoteId(noteid))
      return { author: fallback, opening: { status: 'unavailable' } };
    const result = await getPublicDRep(drepid);
    if (result.status !== 'found')
      return {
        author: fallback,
        opening: {
          status: result.status === 'not-found' ? 'unavailable' : 'failed',
        },
      };
    const author = noteAuthorFromDRep(drepid, result.drep);
    if (!author)
      return { author: fallback, opening: { status: 'unavailable' } };
    return {
      author,
      opening: await getNoteDetail(
        noteid,
        author.profileId,
        'omit',
        AbortSignal.timeout(5000),
      ),
    };
  },
);

/** The author's own ID, not the form asked for, so a note has one address. */
const notePath = (authorId: string, noteid: string) =>
  `${profileTabPath(authorId, 'notes')}/${encodeURIComponent(noteid)}` as const;

/** Only a note everyone may read is indexed or described. */
function publicNote(result: NoteDetail) {
  return result.status === 'readable' && result.note.visibility === 'everyone'
    ? result.note
    : null;
}

export async function noteDetailGraph(
  locale: Locale,
  noteid: string,
  { author, opening }: { author: NoteAuthorProfile; opening: NoteDetail },
) {
  const note = publicNote(opening);
  if (!note) return null;
  const t = await getTranslations({ locale, namespace: 'noteDetail' });
  return pageGraph({
    locale,
    path: notePath(author.id, noteid),
    indexable: true,
    name: note.title,
    inLanguage: note.language ?? null,
    mainEntity: noteSubject(note, author.id),
    trail: noteTrail(t, author, { label: note.title }),
  });
}

export async function noteDetailMetadata(
  locale: Locale,
  authorId: string,
  noteid: string,
  result: NoteDetail,
): Promise<Metadata> {
  const note = publicNote(result);
  const readable = note !== null;
  // Only a public note has its own image (#800); the rest keep the branded card.
  const [messages, hash] = await Promise.all([
    getLocaleMessages(locale),
    readable ? getOgImageHash('note', noteid, locale) : null,
  ]);
  const t = createTranslator({ locale, messages, namespace: 'noteDetail' });
  const title = note ? note.title : t('note');
  const description = t('source');
  const canonical = publicCanonical(locale, notePath(authorId, noteid));
  return {
    title: { absolute: siteTitle(title) },
    description,
    alternates: { canonical },
    robots: { index: readable, follow: true },
    ...publicOgMetadata({
      locale,
      title: siteTitle(title),
      description,
      url: canonical,
      type: 'article',
      image: { type: 'note', id: noteid, hash, alt: siteTitle(title) },
      readable,
    }),
  };
}
