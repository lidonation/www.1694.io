import { getTranslations } from 'next-intl/server';
import { PulseFeed } from '@/components/pulse/PulseFeed';
import { pulseFilters } from '@/lib/pulse';
import { getPulseOpening } from '@/services/requests/getPulse';
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pulse' });
  return {
    title: t('title'),
    description: t('description'),
    robots: { index: false, follow: true },
  };
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const params = new URLSearchParams(
    Object.entries(query).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  const filters = pulseFilters(params);
  const opening = await getPulseOpening(filters, params.get('at') ?? undefined);
  return <PulseFeed opening={opening} filters={filters} />;
}
