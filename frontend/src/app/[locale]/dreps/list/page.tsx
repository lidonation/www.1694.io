import { Suspense, use } from 'react';
import { DirectoryLoading } from '@/components/directory/DirectoryLoading';
import { DirectoryResults } from '@/components/directory/DirectoryResults';
import { getTranslations } from 'next-intl/server';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { pageGraph } from '@/lib/webpageStructuredData';
import { sectionTrail } from '@/lib/pageTrails';
import { isLocale, type Locale } from '@/constants/locales';
import { notFound } from 'next/navigation';
import {
  directoryRouteCanonical,
  parseDirectoryState,
  type DirectorySearchParams,
} from '@/lib/directory';
import { publicRouteMetadata } from '@/lib/publicMetadata';

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<DirectorySearchParams>;
};

export async function generateMetadata({ params, searchParams }: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'directory' });
  return {
    title: t('metaTitle'),
    description: t('lead'),
    ...publicRouteMetadata(
      locale,
      '/dreps/list',
      directoryRouteCanonical(await searchParams),
    ),
  };
}

export default async function DRepListPage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <Suspense fallback={<DirectoryLoading />}>
      <FilteredResults locale={locale} searchParams={searchParams} />
    </Suspense>
  );
}

async function ListJsonLd({
  locale,
  params,
}: {
  locale: Locale;
  params: DirectorySearchParams;
}) {
  const t = await getTranslations({ locale, namespace: 'directory' });
  return (
    <WebpageJsonLd
      data={pageGraph({
        locale,
        path: '/dreps/list',
        ...directoryRouteCanonical(params),
        name: t('title'),
        inLanguage: locale,
        mainEntity: 'none',
        trail: sectionTrail(t('home'), t('title')),
      })}
    />
  );
}

function FilteredResults({
  locale,
  searchParams,
}: Pick<PageProps, 'searchParams'> & { locale: Locale }) {
  const params = use(searchParams);
  const state = parseDirectoryState(params);
  return (
    <Suspense fallback={<DirectoryLoading page={state.page} />}>
      <DirectoryResults
        state={state}
        structuredData={<ListJsonLd locale={locale} params={params} />}
      />
    </Suspense>
  );
}
