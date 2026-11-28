import DRepsMetrics from '@/components/atoms/DRepsMetrics';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { cx, focusRing } from '@/components/ui/classes';
import DRepsTable from '@/components/molecules/DRepsTable';
import DirectoryToolbar from '@/components/molecules/DirectoryToolbar';
import { Link } from '@/navigation';
import { getTranslations } from 'next-intl/server';
import { isLocale } from '@/constants/locales';
import { notFound } from 'next/navigation';
import {
  directoryCanonical,
  parseDirectoryState,
  type DirectorySearchParams,
} from '@/lib/directory';
import { publicRouteMetadata } from '@/lib/publicMetadata';
import { getDirectoryPage } from '@/services/requests/getDirectoryPage';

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
  const [t, data] = await Promise.all([
    getTranslations({ locale, namespace: 'directory' }),
    getDirectoryPage(state),
  ]);
  return (
    <div
      data-directory-frame
      className="text-text-primary gap-space-6 py-space-6 flex min-w-0 flex-col"
    >
      <Breadcrumbs
        items={[{ label: t('home'), href: '/' }, { label: t('title') }]}
      />
      <header className="gap-space-3 flex flex-col items-start">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body text-text-secondary max-w-[72ch]">
          {t('lead')}
        </p>
        <Link
          href="/dreps"
          className={cx(
            'type-body text-action-primary rounded-small underline underline-offset-4',
            focusRing,
          )}
        >
          {t('what')}
        </Link>
      </header>
      <section
        data-directory-slot="governance-figures"
        className="overflow-x-auto"
      >
        <h2 className="sr-only">{t('figures')}</h2>
        <DRepsMetrics />
      </section>
      <section data-directory-slot="discovery-toolbar" className="min-w-0">
        <h2 className="sr-only">{t('filters')}</h2>
        <DirectoryToolbar />
      </section>
      <section data-directory-slot="directory-results" className="min-w-0">
        <h2 className="sr-only">{t('results')}</h2>
        <DRepsTable
          {...state}
          initialData={data ?? undefined}
          serverUnavailable={!data}
          resultCountState={state}
        />
      </section>
    </div>
  );
}
