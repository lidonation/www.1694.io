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
import { publicOgMetadata, publicOrigin } from '@/lib/publicMetadata';
import { createTranslator } from 'next-intl';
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
export async function noteDetailMetadata(
  locale: Locale,
  drepid: string,
  noteid: string,
  result: NoteDetail,
): Promise<Metadata> {
  const readable =
    result.status === 'readable' && result.note.visibility === 'everyone';
  // Only a public note has its own image (#800); the rest keep the branded card.
  const [messages, hash] = await Promise.all([
    getLocaleMessages(locale),
    readable ? getOgImageHash('note', noteid, locale) : null,
  ]);
  const t = createTranslator({ locale, messages, namespace: 'noteDetail' });
  const title = readable ? result.note.title : t('note');
  const description = t('source');
  const canonical = `${publicOrigin()}/${encodeURIComponent(locale)}/dreps/${encodeURIComponent(drepid)}/notes/${encodeURIComponent(noteid)}`;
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
