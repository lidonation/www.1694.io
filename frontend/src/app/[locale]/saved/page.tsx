import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OfflineCopy } from '@/components/offline/OfflineCopy';
import { SavedItemsList } from '@/components/offline/SavedItemsList';

// Updating from the list needs the settings that only a request-time page has.
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'savedItems' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

/** Holds nothing of the reader: the browser fills the list in from the device. */
export default function Page() {
  return (
    <>
      <OfflineCopy />
      <SavedItemsList />
    </>
  );
}
