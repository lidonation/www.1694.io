import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import {
  entityPageFrame,
  entityPath,
  isIndexableEntityPage,
  type EntityProfileTab,
} from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';
import {
  metaDescription,
  publicRouteMetadata,
  type PublicMetadataPath,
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
  const result = await loadEntityProfile(slug);
  if (result.status !== 'found') {
    const { metadata } = entityPageFrame(undefined, tab);
    return { ...metadata, robots: { index: false, follow: true } };
  }
  const profile = result.value;
  return {
    ...entityPageFrame(
      { slug: profile.slug, name: profile.identity.name.value },
      tab,
    ).metadata,
    description: metaDescription(profile.identity.description?.value ?? null),
    // Owner tabs keep the frame's noindex.
    ...publicRouteMetadata(
      locale as Locale,
      entityPath(profile.slug, tab) as PublicMetadataPath,
      { query: '', indexable: isIndexableEntityPage(tab) },
    ),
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
    <EntityProfileClient
      slug={slug}
      seed={result}
      tab={tab}
      claimsEnabled={await entityClaimsEnabled()}
    />
  );
}
