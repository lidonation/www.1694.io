import { Suspense } from 'react';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { listGraph } from '@/lib/webpageStructuredData';
import { getTranslations } from 'next-intl/server';
import { MboDirectory } from '@/components/mbos/MboDirectory';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { filterMboGroups } from '@/lib/mboGroups';
import {
  mboDirectoryPath,
  mboLocation,
  mboPageFrame,
  mboPath,
} from '@/lib/mboRoutes';
import { publicOrigin } from '@/lib/publicMetadata';
import { isLocale, type Locale } from '@/constants/locales';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
/** Only the unfiltered English directory is indexed, and only once it is read. */
async function isIndexed(locale: Locale, search: Props['searchParams']) {
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(await search)) {
    if (Array.isArray(values))
      for (const value of values) query.append(key, value);
    else if (values !== undefined) query.append(key, values);
  }
  const location = mboLocation(query.toString());
  const filtered = Boolean(
    location.state.q || location.state.kind || location.state.role,
  );
  return locale === 'en' && !filtered && Boolean(await getMboGroups());
}

export async function generateMetadata({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return {
    ...mboPageFrame().metadata,
    alternates: {
      canonical: `${publicOrigin()}/${locale}${mboDirectoryPath}`,
    },
    robots: {
      index: await isIndexed(locale, searchParams),
      follow: true,
    },
  };
}
async function DirectoryResults({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [groups, indexable, shell] = await Promise.all([
    getMboGroups(),
    isIndexed(locale, searchParams),
    getTranslations({ locale, namespace: 'shell' }),
  ]);
  const labels = { home: shell('home'), title: shell('mbos') };
  return (
    <>
      <WebpageJsonLd
        data={listGraph({
          locale,
          path: mboDirectoryPath,
          indexable,
          name: labels.title,
          inLanguage: locale,
          // The directory shows the groups in this order, not in the read's.
          items:
            groups &&
            filterMboGroups(groups, { q: '' }).map(({ name, slug }) => ({
              name,
              path: mboPath(slug),
            })),
          trail: mboPageFrame(undefined, labels).breadcrumbs,
        })}
      />
      <MboDirectory groups={groups} />
    </>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<MboDirectory loading />}>
      <DirectoryResults {...props} />
    </Suspense>
  );
}
