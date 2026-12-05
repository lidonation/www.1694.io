'use client';

import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { entityPath } from '@/lib/entityRoutes';
import type { EntityProfileResult } from '@/lib/entityProfile';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import { EntityProfile } from './EntityProfile';
import { entityStatus } from '@/lib/entityProfile';
import { EntityOwnershipProvider } from './EntityOwnership';
import { EntityRecord } from './EntityRecord';

/** The profile page: the server's read first, then Try again reads it once more. */
export function EntityProfileClient({
  slug,
  seed,
  tab = 'profile',
}: {
  slug: string;
  tab?: 'profile' | 'record' | 'edit' | 'wallets';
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
  const content =
    tab === 'record' && result.status === 'found' ? (
      <EntityRecord profile={result.value} />
    ) : (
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
  return result.status === 'found' ? (
    <EntityOwnershipProvider
      key={result.value.slug}
      slug={result.value.slug}
      claimed={entityStatus(result.value) !== 'unclaimed'}
    >
      {content}
    </EntityOwnershipProvider>
  ) : (
    content
  );
}
