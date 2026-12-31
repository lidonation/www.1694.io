'use client';

import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { entityPath, type EntityProfileTab } from '@/lib/entityRoutes';
import { entityStatus, type EntityProfileResult } from '@/lib/entityProfile';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import { EntityProfile } from './EntityProfile';
import { EntityBodyOfWork } from './EntityBodyOfWork';
import { EntityEditDetails } from './EntityEditDetails';
import { EntityOwnerAccess, EntityOwnershipProvider } from './EntityOwnership';
import { EntityRecord } from './EntityRecord';
import { EntityWallets } from './EntityWallets';

/** The profile page: the server's read first, then Try again reads it once more. */
export function EntityProfileClient({
  slug,
  seed,
  tab = 'profile',
  claimsEnabled = false,
}: {
  slug: string;
  tab?: EntityProfileTab;
  claimsEnabled?: boolean;
  seed: Exclude<EntityProfileResult, { status: 'moved' }>;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const locale = useLocale();
  const key = ['entity-profile', slug];
  const query = useQuery<EntityProfileResult>({
    queryKey: key,
    queryFn: async () => {
      const next = await getEntityProfile(slug);
      const previous = client.getQueryData<EntityProfileResult>(key);
      // A failed re-read keeps the profile already on screen.
      return next.status === 'failed' && previous?.status === 'found'
        ? previous
        : next;
    },
    initialData: seed,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const result = query.data;
  useEffect(() => {
    if (result.status === 'moved')
      router.replace(`/${locale}${entityPath(result.slug, tab)}`);
  }, [result, router, locale, tab]);
  const profileView = (
    <EntityProfile
      slug={slug}
      result={result.status === 'moved' ? { status: 'failed' } : result}
      loading={
        result.status === 'moved' ||
        (query.isFetching && result.status !== 'found')
      }
      onRetry={() => query.refetch()}
    />
  );
  let content = profileView;
  if (result.status === 'found' && tab === 'wallets')
    content = <EntityWallets profile={result.value} />;
  if (result.status === 'found' && tab === 'body-of-work')
    content = <EntityBodyOfWork profile={result.value} />;
  if (result.status === 'found' && tab === 'record')
    content = <EntityRecord profile={result.value} />;
  // Only the manager gets the form; anyone else keeps the public profile here.
  if (result.status === 'found' && tab === 'edit')
    content = (
      <EntityOwnerAccess fallback={profileView}>
        <EntityEditDetails profile={result.value} />
      </EntityOwnerAccess>
    );
  return result.status === 'found' ? (
    <EntityOwnershipProvider
      key={result.value.slug}
      slug={result.value.slug}
      claimsEnabled={claimsEnabled}
      claimed={entityStatus(result.value) !== 'unclaimed'}
    >
      {content}
    </EntityOwnershipProvider>
  ) : (
    content
  );
}
