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

type Props = { params: Promise<{ locale: string; slug: string }> };
async function read(params: Props['params']) {
  const { slug, locale } = await params;
  if (!isLocale(locale) || !isMboSlug(slug)) notFound();
  // The directory names related groups and keeps the cycle address state; the
  // group's own record comes from its detail read. Either can fail alone.
  const [result, groups] = await Promise.all([
    loadMboGroupDetail(slug),
    getMboGroups(),
  ]);
  const group = groups?.find((item) => item.slug === slug);
  if (result.status === 'not-found' || (groups && !group)) notFound();
  const detail = result.status === 'ok' ? result.detail : undefined;
  const name = detail?.identity.name ?? group?.name;
  return { locale, slug, detail, group, groups, name };
}
export async function generateMetadata({ params }: Props) {
  const { locale, slug, detail, group, name } = await read(params);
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
export default async function Page({ params }: Props) {
  const { locale, detail, group, groups } = await read(params);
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
