'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { EntityProfileResult } from '@/lib/entityProfile';
import type { DisputeSubject } from '@/lib/entityDispute';
import { entityPath } from '@/lib/entityRoutes';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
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
  const [result, setResult] = useState(seed);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const locale = useLocale();
  async function retry() {
    setLoading(true);
    const next = await getEntityProfile(slug);
    if (next.status === 'moved') {
      const query = initialSubject ? `?subject=${initialSubject}` : '';
      router.replace(`/${locale}${entityPath(next.slug, 'dispute')}${query}`);
    } else {
      setResult(next);
      setLoading(false);
    }
  }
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
