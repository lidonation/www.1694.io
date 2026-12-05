import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { entityPageFrame, entityPath } from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';
import {
  metaDescription,
  publicRouteMetadata,
  type PublicMetadataPath,
} from '@/lib/publicMetadata';
import type { Locale } from '@/constants/locales';

export type EntityTabParams = Promise<{ locale: string; slug: string }>;
type EntityTab = 'profile' | 'record' | 'edit' | 'wallets';

/** Metadata for a public entity tab: noindex unless the profile is found. */
export async function entityTabMetadata(
  params: EntityTabParams,
  tab: EntityTab,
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
    ...publicRouteMetadata(
      locale as Locale,
      entityPath(profile.slug, tab) as PublicMetadataPath,
    ),
  };
}

/** A public entity tab: a retired alias moves to the same tab on its slug. */
export async function renderEntityTab(params: EntityTabParams, tab: EntityTab) {
  const { locale, slug } = await params;
  const result = await loadEntityProfile(slug);
  if (result.status === 'moved')
    permanentRedirect(`/${locale}${entityPath(result.slug, tab)}`);
  return <EntityProfileClient slug={slug} seed={result} tab={tab} />;
}
