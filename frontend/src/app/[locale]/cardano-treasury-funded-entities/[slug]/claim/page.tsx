import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { EntityClaimClient } from '@/components/entities/EntityClaimClient';

import { entityPath } from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';
import { entityClaimsEnabled } from '@/lib/entityClaimFeature';
import { entityFormMetadata, type EntityTabParams } from '../entityTabPage';

export async function generateMetadata({
  params,
}: {
  params: EntityTabParams;
}): Promise<Metadata> {
  if (!(await entityClaimsEnabled()))
    return { robots: { index: false, follow: true } };
  return entityFormMetadata(params, 'claim');
}

export default async function EntityClaimPage({
  params,
}: {
  params: EntityTabParams;
}) {
  const { slug, locale } = await params;
  if (!(await entityClaimsEnabled())) notFound();
  const result = await loadEntityProfile(slug);
  if (result.status === 'moved') {
    permanentRedirect(`/${locale}${entityPath(result.slug, 'claim')}`);
  }
  return <EntityClaimClient key={slug} slug={slug} seed={result} />;
}
