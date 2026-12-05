import type { Metadata } from 'next';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { isEntitySlug } from '@/lib/entityRoutes';
import { SiteNotFound } from '../not-found';

export const metadata: Metadata = { robots: { index: false, follow: true } };

/** The loopback page behind the entity family's 404 and 503 (entityRouteResponse). */
export default async function EntityRouteStatus({
  searchParams,
}: {
  searchParams: Promise<{
    path?: string;
    entity?: string;
    status?: string;
    tab?: string;
  }>;
}) {
  const query = await searchParams;
  if (query.entity && isEntitySlug(query.entity))
    return (
      <EntityProfileClient
        slug={query.entity}
        tab={
          query.tab === 'edit' ||
          query.tab === 'wallets' ||
          query.tab === 'record'
            ? query.tab
            : 'profile'
        }
        seed={{ status: query.status === '503' ? 'failed' : 'not-found' }}
      />
    );
  return <SiteNotFound pathname={query.path ?? ''} />;
}
