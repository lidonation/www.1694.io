import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import { entityAwardsSchema } from '@/lib/entityBodyOfWork';

export async function getEntityAwards(slug: string, signal?: AbortSignal) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/awards`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error(`Entity awards: ${response.status}`);
  return entityAwardsSchema.parse(await response.json());
}
