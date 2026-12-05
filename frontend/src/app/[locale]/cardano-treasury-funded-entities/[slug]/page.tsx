import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { entityPageFrame, entityPath } from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadEntityProfile(slug);
  if (result.status !== 'found') {
    const { metadata } = entityPageFrame();
    return { ...metadata, robots: { index: false, follow: true } };
  }
  return entityPageFrame({
    slug: result.value.slug,
    name: result.value.identity.name.value,
  }).metadata;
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
