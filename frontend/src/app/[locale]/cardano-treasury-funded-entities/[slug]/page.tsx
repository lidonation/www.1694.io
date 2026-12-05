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

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug, locale } = await params;
  const result = await loadEntityProfile(slug);
  if (result.status !== 'found') {
    const { metadata } = entityPageFrame();
    return { ...metadata, robots: { index: false, follow: true } };
  }
  const profile = result.value;
  return {
    ...entityPageFrame({
      slug: profile.slug,
      name: profile.identity.name.value,
    }).metadata,
    description: metaDescription(profile.identity.description?.value ?? null),
    ...publicRouteMetadata(
      locale as Locale,
      entityPath(profile.slug) as PublicMetadataPath,
    ),
  };
}

export default async function EntityProfilePage({
  params,
}: {
  params: Params;
}) {
  const { locale, slug } = await params;
  const result = await loadEntityProfile(slug);
  if (result.status === 'moved')
    permanentRedirect(`/${locale}${entityPath(result.slug)}`);
  return <EntityProfileClient slug={slug} seed={result} />;
}
