import type { z, ZodType } from 'zod';
import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';

/** An anonymous read of one part of an entity. The API may read the chain and Catalyst Explorer for it. */
export async function getEntityPart<Schema extends ZodType>(
  slug: string,
  part: 'awards' | 'body-of-work',
  schema: Schema,
  signal?: AbortSignal,
): Promise<z.output<Schema>> {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/${part}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error(`Entity ${part}: ${response.status}`);
  return schema.parse(await response.json());
}
