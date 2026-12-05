import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { EntityDirectoryPage } from '@/components/entities/EntityDirectoryPage';
import { EntityDirectoryLoading } from '@/components/entities/EntityDirectoryLoading';
import {
  entityDirectoryLocation,
  entityDirectoryQuery,
} from '@/lib/entityDirectory';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import { publicOrigin } from '@/lib/publicMetadata';
import { getEntitiesPage } from '@/services/requests/getEntitiesPage';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
async function directoryState(search: Props['searchParams']) {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(await search))
    for (const value of Array.isArray(values)
      ? values
      : values === undefined
        ? []
        : [values])
      params.append(key, value);
  return entityDirectoryLocation(params.toString());
}
export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'entityDirectory' });
  const { state } = await directoryState(searchParams);
  const filtered = Boolean(
    state.q || state.kind || state.profile || state.page > 1,
  );
  const query = entityDirectoryQuery(state);
  return {
    title: t('title'),
    description: t('lead'),
    alternates: {
      canonical: `${publicOrigin()}/${locale}${entityDirectoryPath}${query ? `?${query}` : ''}`,
    },
    robots: { index: locale === 'en' && !filtered, follow: true },
  };
}
async function Results({ searchParams }: Pick<Props, 'searchParams'>) {
  const { state } = await directoryState(searchParams);
  const initialData = await getEntitiesPage(state).catch(() => undefined);
  return (
    <EntityDirectoryPage
      initialData={initialData}
      initialQuery={entityDirectoryQuery(state)}
    />
  );
}
export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<EntityDirectoryLoading />}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}
