import { getTranslations } from 'next-intl/server';
import { PulseFeed } from '@/components/pulse/PulseFeed';
import { pulseFilters } from '@/lib/pulse';
import type { PulseSelection } from '@/components/pulse/filter.types';
import { resolvePulseFilters } from '@/services/requests/pulseSelections';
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
  let filters = pulseFilters(params, false);
  let selections: PulseSelection[] = (['drep', 'action'] as const).flatMap(
    (kind) =>
      filters[kind]
        ? [{ kind, id: filters[kind]!, label: filters[kind]! }]
        : [],
  );
  try {
    const resolved = await resolvePulseFilters(filters);
    filters = resolved.filters;
    selections = resolved.selections;
  } catch {
    // An unavailable lookup is not evidence that an ID is unknown.
    if (filters.type || filters.action) filters.category = 'va';
  }
  const opening = await getPulseOpening(filters, params.get('at') ?? undefined);
  return (
    <PulseFeed opening={opening} filters={filters} selections={selections} />
  );
}
