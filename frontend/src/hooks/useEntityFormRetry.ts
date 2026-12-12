'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { EntityProfileResult } from '@/lib/entityProfile';
import { entityPath } from '@/lib/entityRoutes';
import { getEntityProfile } from '@/services/requests/getEntityProfile';

/**
 * The profile read behind a claim or dispute form: Try again reads it once
 * more, and a retired alias moves to the same form on its current slug.
 */
export function useEntityFormRetry(
  slug: string,
  seed: Exclude<EntityProfileResult, { status: 'moved' }>,
  page: 'claim' | 'dispute',
  query = '',
) {
  const [result, setResult] = useState(seed);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const locale = useLocale();
  async function retry() {
    setLoading(true);
    const next = await getEntityProfile(slug);
    if (next.status === 'moved')
      router.replace(`/${locale}${entityPath(next.slug, page)}${query}`);
    else {
      setResult(next);
      setLoading(false);
    }
  }
  return { result, loading, retry };
}
