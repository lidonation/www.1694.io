import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import { entityMeSchema } from '@/hooks/entityOwnership.types';

export async function getEntityMe(slug: string, signal?: AbortSignal) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/me`,
    {
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error('Could not check entity access');
  return entityMeSchema.parse(await response.json());
}
