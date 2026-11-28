import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { siteTitle } from '@/lib/brandMetadata';
import type { ProfileRouteParams } from '@/lib/profileMetadata';

// Non-streaming generation preserves the HTTP 404, as in [...rest].
export const dynamic = 'force-static';

export async function generateMetadata({
  params,
}: {
  params: ProfileRouteParams;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'system' });
  return {
    title: { absolute: siteTitle(t('unknownDRep')) },
    robots: { index: false, follow: true },
  };
}

export default function UnknownDRepStatus() {
  notFound();
}
