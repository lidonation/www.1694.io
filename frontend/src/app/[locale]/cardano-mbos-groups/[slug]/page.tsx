import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { MboDetail } from '@/components/mbos/MboDetail';
import { StatePanel } from '@/components/ui/StatePanel';
import { getTranslations } from 'next-intl/server';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { loadMboGroupDetail } from '@/services/requests/getMboGroupDetail';
import { isMboSlug, mboPageFrame, mboPath } from '@/lib/mboRoutes';
import { publicOrigin } from '@/lib/publicMetadata';

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};
async function read({ params, searchParams }: Props) {
  const { slug, locale } = await params;
  if (!isLocale(locale) || !isMboSlug(slug)) notFound();
  // A repeated or malformed cycle is not asked for; the page corrects it.
  const cycle = (await searchParams)?.cycle;
  // The directory names related groups; the group's own record and its
  // selected cycle come from the detail read. Either can fail alone.
  const [result, groups] = await Promise.all([
    loadMboGroupDetail(slug, typeof cycle === 'string' ? cycle : undefined),
    getMboGroups(),
  ]);
  const group = groups?.find((item) => item.slug === slug);
  if (result.status === 'not-found' || (groups && !group)) notFound();
  const detail = result.status === 'ok' ? result.detail : undefined;
  const name = detail?.identity.name ?? group?.name;
  return { locale, slug, detail, group, groups, name };
}
export async function generateMetadata(props: Props) {
  const { locale, slug, detail, group, name } = await read(props);
  const known = name ? { slug, name } : undefined;
  return {
    ...mboPageFrame(known).metadata,
    robots: {
      index: locale === 'en' && Boolean(detail && group),
      follow: true,
    },
    ...(known && {
      alternates: {
        canonical: `${publicOrigin()}/${locale}${mboPath(known.slug)}`,
      },
    }),
  };
}
export default async function Page(props: Props) {
  const { locale, detail, group, groups } = await read(props);
  if (!detail) {
    const t = await getTranslations({ locale, namespace: 'mboRoutes' });
    return (
      <StatePanel headingLevel={1} variant="page" title={t('failed')}>
        <p>{t('failedBody')}</p>
      </StatePanel>
    );
  }
  return (
    <Suspense>
      <MboDetail detail={detail} group={group} groups={groups} />
    </Suspense>
  );
}
