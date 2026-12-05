import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { EntityDisputeClient } from '@/components/entities/EntityDisputeClient';
import { disputeSubject } from '@/lib/entityDispute';
import { entityPageFrame, entityPath } from '@/lib/entityRoutes';
import { loadEntityProfile } from '@/services/requests/getEntityProfile';
import type { EntityTabParams } from '../entityTabPage';

export async function generateMetadata({
  params,
}: {
  params: EntityTabParams;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadEntityProfile(slug);
  const identity =
    result.status === 'found'
      ? { slug: result.value.slug, name: result.value.identity.name.value }
      : undefined;
  return {
    ...entityPageFrame(identity, 'dispute').metadata,
    robots: { index: false, follow: true },
  };
}

export default async function EntityDisputePage({
  params,
  searchParams,
}: {
  params: EntityTabParams;
  searchParams: Promise<{ subject?: string | string[] }>;
}) {
  const { slug, locale } = await params;
  const initialSubject = disputeSubject((await searchParams).subject);
  const result = await loadEntityProfile(slug);
  if (result.status === 'moved') {
    const query = initialSubject ? `?subject=${initialSubject}` : '';
    permanentRedirect(
      `/${locale}${entityPath(result.slug, 'dispute')}${query}`,
    );
  }
  return (
    <EntityDisputeClient
      key={slug}
      slug={slug}
      seed={result}
      initialSubject={initialSubject}
    />
  );
}
