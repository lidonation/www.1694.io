import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import NotesPage from '@/components/dreps/notes/NotesPage';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { readGlobalNotesPage } from '@/services/requests/readGlobalNotesPage';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ locale: string }> };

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

export default async function Notes({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Anonymous HTML and route payloads never receive request cookies or a wallet identity.
  const opening = await readGlobalNotesPage(
    'omit',
    AbortSignal.timeout(5000),
  ).catch(() => null);
  return <NotesPage opening={opening} />;
}
