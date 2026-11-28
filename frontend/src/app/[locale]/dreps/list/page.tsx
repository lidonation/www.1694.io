import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { Suspense } from 'react';
import { DirectoryLoading } from '@/components/directory/DirectoryLoading';
import { DirectoryResults } from '@/components/directory/DirectoryResults';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { notFound } from 'next/navigation';
import {
  directoryCanonical,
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
      directoryCanonical(parseDirectoryState(await searchParams)),
    ),
  };
}

export default async function DRepListPage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const state = parseDirectoryState(await searchParams);
  return (
    <DirectoryFrame>
      <Suspense
        key={JSON.stringify(state)}
        fallback={<DirectoryLoading page={state.page} />}
      >
        <DirectoryResults state={state} />
      </Suspense>
    </DirectoryFrame>
  );
}
