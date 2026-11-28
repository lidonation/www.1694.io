import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProfileStatus } from '@/components/profiles/ProfileStatus';
import { isLocale } from '@/constants/locales';
import { siteTitle } from '@/lib/brandMetadata';
export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ id?: string; status?: string }>;
};

// The proxy renders an unknown or unreachable profile from here, so the
// answer keeps its status; the unknown DRep keeps its own title.
export async function generateMetadata({ params, searchParams }: Props) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(locale)) notFound();
  const robots = { index: false, follow: false };
  if (query.status !== '404') return { robots };
  const t = await getTranslations({ locale, namespace: 'system' });
  return { title: { absolute: siteTitle(t('unknownDRep')) }, robots };
}

export default async function ProfileStatusPage({ searchParams }: Props) {
  const query = await searchParams;
  return (
    <ProfileStatus
      drepId={query.id || ''}
      status={query.status === '404' ? 404 : 503}
    />
  );
}
