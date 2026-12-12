'use client';

import type { EntityProfileResult } from '@/lib/entityProfile';
import type { DisputeSubject } from '@/lib/entityDispute';
import { useEntityFormRetry } from '@/hooks/useEntityFormRetry';
import { EntityProfile } from './EntityProfile';
import { EntityDispute } from './EntityDispute';

export function EntityDisputeClient({
  slug,
  seed,
  initialSubject,
}: {
  slug: string;
  seed: Exclude<EntityProfileResult, { status: 'moved' }>;
  initialSubject?: DisputeSubject;
}) {
  const { result, loading, retry } = useEntityFormRetry(
    slug,
    seed,
    'dispute',
    initialSubject ? `?subject=${initialSubject}` : '',
  );
  if (result.status === 'found')
    return (
      <EntityDispute
        key={result.value.slug}
        slug={result.value.slug}
        name={result.value.identity.name.value}
        initialSubject={initialSubject}
      />
    );
  return (
    <EntityProfile
      slug={slug}
      result={result}
      loading={loading}
      onRetry={retry}
    />
  );
}
