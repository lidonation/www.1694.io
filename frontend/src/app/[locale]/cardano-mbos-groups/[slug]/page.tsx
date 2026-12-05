import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { isLocale } from '@/constants/locales';
import { MboDetail } from '@/components/mbos/MboDetail';
import { StatePanel } from '@/components/ui/StatePanel';
import { getTranslations } from 'next-intl/server';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { isMboSlug, mboPageFrame, mboPath } from '@/lib/mboRoutes';
import { publicOrigin } from '@/lib/publicMetadata';

type Props = { params: Promise<{ locale: string; slug: string }> };
async function read(params: Props['params']) {
  const { slug, locale } = await params;
  if (!isLocale(locale) || !isMboSlug(slug)) notFound();
  const groups = await getMboGroups();
  const group = groups?.find((item) => item.slug === slug);
  if (groups && !group) notFound();
  return { locale, group };
}
export async function generateMetadata({ params }: Props) {
  const { locale, group } = await read(params);
  return {
    ...mboPageFrame(group).metadata,
    robots: { index: locale === 'en' && Boolean(group), follow: true },
    ...(group && {
      alternates: {
        canonical: `${publicOrigin()}/${locale}${mboPath(group.slug)}`,
      },
    }),
  };
}
export default async function Page({ params }: Props) {
  const { locale, group } = await read(params);
  if (!group) {
    const t = await getTranslations({ locale, namespace: 'mboRoutes' });
    return (
      <StatePanel headingLevel={1} variant="page" title={t('failed')}>
        <p>{t('failedBody')}</p>
      </StatePanel>
    );
  }
  return (
    <Suspense>
      <MboDetail group={group} />
    </Suspense>
  );
}
