import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { listGraph } from '@/lib/webpageStructuredData';
import { noteListItem } from '@/lib/noteStructuredData';
import { sectionTrail } from '@/lib/pageTrails';
import NotesPage from '@/components/dreps/notes/NotesPage';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import {
  readNotesPage,
  SERVER_NOTES_PAGES,
} from '@/services/requests/getProfileNotes';
import { loadGlobalNotes } from '@/services/requests/loadGlobalNotes';
import { readGlobalNotesPage } from '@/services/requests/readGlobalNotesPage';

export const dynamic = 'force-dynamic';
type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'globalNotes' });
  return {
    title: t('title'),
    description: t('lead'),
    ...publicRouteMetadata(locale, '/dreps/notes'),
  };
}

export default async function Notes({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Anonymous HTML and route payloads never receive request cookies or a wallet identity.
  const query = await searchParams;
  const requestedPage = readNotesPage(query.page);
  const signal = AbortSignal.timeout(5000);
  const opening = await loadGlobalNotes(
    Math.min(requestedPage, SERVER_NOTES_PAGES),
    (page) => readGlobalNotesPage('omit', signal, page),
  ).catch(() => null);
  const t = await getTranslations({ locale, namespace: 'globalNotes' });
  return (
    <>
      <WebpageJsonLd
        data={listGraph({
          locale,
          path: '/dreps/notes',
          indexable: true,
          name: t('title'),
          inLanguage: locale,
          items: opening?.notes.map(noteListItem),
          trail: sectionTrail(t('home'), t('title')),
        })}
      />
      <NotesPage
        opening={opening}
        requestedPage={requestedPage}
        requestedNetwork={
          typeof query.network === 'string' ? query.network : ''
        }
      />
    </>
  );
}
