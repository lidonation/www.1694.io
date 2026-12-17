import { EntityClaimClient } from '@/components/entities/EntityClaimClient';
import { entityClaimsEnabled } from '@/lib/entityClaimFeature';
import type { Metadata } from 'next';
import { EntityDisputeClient } from '@/components/entities/EntityDisputeClient';
import { disputeSubject } from '@/lib/entityDispute';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import { isEntityProfileTab, isEntitySlug } from '@/lib/entityRoutes';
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
    subject?: string | string[];
  }>;
}) {
  const query = await searchParams;
  if (
    query.entity &&
    isEntitySlug(query.entity) &&
    query.tab === 'claim' &&
    (await entityClaimsEnabled())
  )
    return (
      <EntityClaimClient
        slug={query.entity}
        seed={{ status: query.status === '503' ? 'failed' : 'not-found' }}
      />
    );
  if (query.entity && isEntitySlug(query.entity) && query.tab === 'dispute')
    return (
      <EntityDisputeClient
        initialSubject={disputeSubject(query.subject)}
        key={query.entity}
        slug={query.entity}
        seed={{ status: query.status === '503' ? 'failed' : 'not-found' }}
      />
    );
  if (query.entity && isEntitySlug(query.entity))
    return (
      <EntityProfileClient
        claimsEnabled={await entityClaimsEnabled()}
        slug={query.entity}
        tab={isEntityProfileTab(query.tab) ? query.tab : 'profile'}
        seed={{ status: query.status === '503' ? 'failed' : 'not-found' }}
      />
    );
  return <SiteNotFound pathname={query.path ?? ''} />;
}
