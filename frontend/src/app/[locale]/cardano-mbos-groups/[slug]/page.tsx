import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { isLocale, type Locale } from '@/constants/locales';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { mboGroupSubject } from '@/lib/mboStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import { getTranslations } from 'next-intl/server';
import { MboDetail } from '@/components/mbos/MboDetail';
import {
  MboDetailFailure,
  MboDetailLoading,
} from '@/components/mbos/MboDetailRecovery';
import { getMboGroups } from '@/services/requests/getMboGroups';
import { loadMboGroupDetail } from '@/services/requests/getMboGroupDetail';
import { isMboSlug, mboPageFrame, mboPath } from '@/lib/mboRoutes';
import { publicOgMetadata, publicOrigin } from '@/lib/publicMetadata';
import { getOgImageHash } from '@/services/requests/ogImages';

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
  // Only a group both reads confirm is indexed, in the language it is listed in.
  const indexable = locale === 'en' && Boolean(detail && group);
  return { locale, slug, detail, group, groups, name, indexable };
}
export async function generateMetadata(props: Props) {
  const { locale, slug, detail, name, indexable } = await read(props);
  const known = name ? { slug, name } : undefined;
  // A group linked to an entity shares that entity's card (#798); a
  // standalone group has no payouts to draw and keeps the branded card.
  const entity =
    detail?.identity.variant === 'entity-linked'
      ? detail.identity.entity.slug
      : null;
  const hash = entity
    ? await getOgImageHash('funded-entity', entity, locale)
    : null;
  return {
    ...mboPageFrame(known).metadata,
    robots: {
      index: indexable,
      follow: true,
    },
    ...(known && mboCardMetadata(locale, known, entity, hash)),
  };
}

/** Canonical address and share card for a group the page can name. */
function mboCardMetadata(
  locale: Locale,
  group: { slug: string; name: string },
  entity: string | null,
  hash: string | null,
) {
  const canonical = `${publicOrigin()}/${locale}${mboPath(group.slug)}`;
  return {
    alternates: { canonical },
    ...publicOgMetadata({
      locale,
      title: group.name,
      url: canonical,
      image: { type: 'funded-entity', id: entity, hash, alt: group.name },
    }),
  };
}

async function GroupContent(props: Props) {
  const { locale, slug, name, detail, group, groups, indexable } =
    await read(props);
  if (!detail) return <MboDetailFailure slug={slug} name={name} />;
  const shell = await getTranslations({ locale, namespace: 'shell' });
  return (
    <>
      <WebpageJsonLd
        data={pageGraph({
          locale,
          path: mboPath(slug),
          indexable,
          name: detail.identity.name,
          inLanguage: 'en',
          mainEntity: mboGroupSubject(detail.identity),
          trail: mboPageFrame(detail.identity, {
            home: shell('home'),
            title: shell('mbos'),
          }).breadcrumbs,
        })}
      />
      <MboDetail detail={detail} group={group} groups={groups} />
    </>
  );
}

export default async function Page(props: Props) {
  const { slug } = await props.params;
  return (
    <Suspense fallback={<MboDetailLoading slug={slug} />}>
      <GroupContent {...props} />
    </Suspense>
  );
}
