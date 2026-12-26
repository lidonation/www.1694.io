import type { EntityProfileResult } from '@/lib/entityProfile';
import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { WebpageJsonLd } from '@/components/seo/WebpageJsonLd';
import { entitySubject } from '@/lib/entityStructuredData';
import { pageGraph } from '@/lib/webpageStructuredData';
import { entityTrail } from '@/lib/pageTrails';
import { getTranslations } from 'next-intl/server';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import {
  entityPageFrame,
  entityPath,
  isEntitySlug,
  isIndexableEntityPage,
  type EntityProfileTab,
} from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';
import { getOgImageHash } from '@/services/requests/ogImages';
import {
  metaDescription,
  publicOgMetadata,
  publicRouteMetadata,
} from '@/lib/publicMetadata';
import { entityClaimsEnabled } from '@/lib/entityClaimFeature';
import type { Locale } from '@/constants/locales';

export type EntityTabParams = Promise<{ locale: string; slug: string }>;

/** Metadata for a public entity tab: noindex unless the profile is found. */
export async function entityTabMetadata(
  params: EntityTabParams,
  tab: EntityProfileTab,
): Promise<Metadata> {
  const { slug, locale } = await params;
  // The entity's rendered card (#798) is read beside the profile; owner tabs
  // keep the branded card, so they never ask.
  const publicTab = isIndexableEntityPage(tab);
  const [result, hash] = await Promise.all([
    loadEntityProfile(slug),
    publicTab && isEntitySlug(slug)
      ? getOgImageHash('funded-entity', slug, locale as Locale)
      : null,
  ]);
  if (result.status !== 'found') {
    const { metadata } = entityPageFrame(undefined, tab);
    return { ...metadata, robots: { index: false, follow: true } };
  }
  const profile = result.value;
  const name = profile.identity.name.value;
  const description = metaDescription(
    profile.identity.description?.value ?? null,
  );
  // Owner tabs keep the frame's noindex.
  const route = publicRouteMetadata(
    locale as Locale,
    entityPath(profile.slug, tab),
    { query: '', indexable: publicTab },
  );
  return {
    ...entityPageFrame({ slug: profile.slug, name }, tab).metadata,
    description,
    ...route,
    ...publicOgMetadata({
      locale: locale as Locale,
      title: name,
      description,
      url: String(route.alternates?.canonical),
      type: 'profile',
      // A hash read under another spelling of the slug is not this entity's.
      image: {
        type: 'funded-entity',
        id: profile.slug,
        hash: profile.slug === slug ? hash : null,
        alt: name,
      },
      readable: publicTab,
    }),
  };
}

/** Metadata for the claim and dispute forms: named after a found profile, never indexed. */
export async function entityFormMetadata(
  params: EntityTabParams,
  page: 'claim' | 'dispute',
): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadEntityProfile(slug);
  const identity =
    result.status === 'found'
      ? { slug: result.value.slug, name: result.value.identity.name.value }
      : undefined;
  return {
    ...entityPageFrame(identity, page).metadata,
    robots: { index: false, follow: true },
  };
}

/** The profile tab describes the entity; the record tab only itself. */
async function entityTabGraph(
  locale: Locale,
  result: EntityProfileResult,
  tab: EntityProfileTab,
) {
  if (result.status !== 'found') return null;
  const t = await getTranslations({ locale, namespace: 'entityProfile' });
  const profile = result.value;
  const name = profile.identity.name.value;
  return pageGraph({
    locale,
    path: entityPath(profile.slug, tab),
    indexable: isIndexableEntityPage(tab),
    name,
    // The record does not say which language its text is in.
    inLanguage: null,
    mainEntity: tab === 'profile' ? entitySubject(profile) : 'none',
    trail: entityTrail(t, name),
  });
}

/** A public entity tab: a retired alias moves to the same tab on its slug. */
export async function renderEntityTab(
  params: EntityTabParams,
  tab: EntityProfileTab,
) {
  const { locale, slug } = await params;
  const result = await loadEntityProfile(slug);
  if (result.status === 'moved')
    permanentRedirect(`/${locale}${entityPath(result.slug, tab)}`);
  return (
    <>
      <WebpageJsonLd
        data={await entityTabGraph(locale as Locale, result, tab)}
      />
      <EntityProfileClient
        slug={slug}
        seed={result}
        tab={tab}
        claimsEnabled={await entityClaimsEnabled()}
      />
    </>
  );
}
