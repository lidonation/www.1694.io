import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import { entityRecordPageSize, entityRecordSchema } from '@/lib/entityRecord';

export async function getEntityRecord(slug: string, page: number) {
  if (
    !isEntitySlug(slug) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger((page - 1) * entityRecordPageSize)
  )
    throw new Error('Invalid entity record page');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/record?page=${page}&pageSize=${entityRecordPageSize}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    },
  );
  if (!response.ok) throw new Error(`Entity record: ${response.status}`);
  const result = entityRecordSchema.parse(await response.json());
  if (result.currentPage !== page) throw new Error('Wrong entity record page');
  return result;
}
