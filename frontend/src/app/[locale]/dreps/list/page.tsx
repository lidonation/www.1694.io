import { Suspense, use } from 'react';
import { DirectoryLoading } from '@/components/directory/DirectoryLoading';
import { DirectoryResults } from '@/components/directory/DirectoryResults';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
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
      <FilteredResults searchParams={searchParams} />
    </Suspense>
  );
}

function FilteredResults({ searchParams }: Pick<PageProps, 'searchParams'>) {
  const state = parseDirectoryState(use(searchParams));
  return (
    <Suspense fallback={<DirectoryLoading page={state.page} />}>
      <DirectoryResults state={state} />
    </Suspense>
  );
}
