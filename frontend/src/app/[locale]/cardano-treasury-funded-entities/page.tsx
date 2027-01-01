import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { listGraph } from '@/lib/webpageStructuredData';
import { sectionTrail } from '@/lib/pageTrails';
import { EntityDirectoryPage } from '@/components/entities/EntityDirectoryPage';
import { EntityDirectoryLoading } from '@/components/entities/EntityDirectoryLoading';
import {
  entityCanonicalQuery,
  entityDirectoryLocation,
  entityDirectoryQuery,
} from '@/lib/entityDirectory';
import { entityDirectoryPath, entityPath } from '@/lib/entityRoutes';
import { publicOrigin } from '@/lib/publicMetadata';
import { getEntitiesPage } from '@/services/requests/getEntitiesPage';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
async function directoryState(search: Props['searchParams']) {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(await search)) {
    if (values === undefined) continue;
    for (const value of Array.isArray(values) ? values : [values])
      params.append(key, value);
  }
  return entityDirectoryLocation(params.toString());
}
/** Only the first page of the unfiltered English directory is indexed. */
const isIndexed = (
  locale: string,
  state: Awaited<ReturnType<typeof directoryState>>['state'],
) =>
  locale === 'en' &&
  !(state.q || state.kind || state.profile || state.page > 1);

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'entityDirectory' });
  const { state } = await directoryState(searchParams);
  const query = entityCanonicalQuery(state);
  return {
    title: t('title'),
    description: t('lead'),
    alternates: {
      canonical: `${publicOrigin()}/${locale}${entityDirectoryPath}${query ? `?${query}` : ''}`,
    },
    robots: { index: isIndexed(locale, state), follow: true },
  };
}
async function Results({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'entityDirectory' });
  const { state } = await directoryState(searchParams);
  // The network has its own request, which its own code makes in the browser.
  const initialData =
    state.view === 'network'
      ? undefined
      : await getEntitiesPage(state).catch(() => undefined);
  return (
    <>
      <WebpageJsonLd
        data={listGraph({
          locale,
          path: entityDirectoryPath,
          query: entityCanonicalQuery(state),
          indexable: isIndexed(locale, state),
          name: t('title'),
          inLanguage: locale,
          items: initialData?.data.map(({ name, slug }) => ({
            name,
            path: entityPath(slug),
          })),
          trail: sectionTrail(t('home'), t('title')),
        })}
      />
      <EntityDirectoryPage
        initialData={initialData}
        initialQuery={entityDirectoryQuery(state)}
      />
    </>
  );
}
export default function Page(props: Props) {
  return (
    <Suspense fallback={<EntityDirectoryLoading />}>
      <Results {...props} />
    </Suspense>
  );
}
