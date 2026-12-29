import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import { entityBodyOfWorkSchema } from '@/lib/entityBodyOfWork';

export async function getEntityBodyOfWork(slug: string) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/body-of-work`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      // The API reads the chain and Catalyst Explorer for this answer.
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error(`Entity body of work: ${response.status}`);
  return entityBodyOfWorkSchema.parse(await response.json());
}
