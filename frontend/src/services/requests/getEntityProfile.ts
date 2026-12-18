import { cache } from 'react';
import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  entityActionSchema,
  entityProfileFromBody,
  entityProposalSchema,
  type EntityProfileResult,
} from '@/lib/entityProfile';
import { z } from 'zod';
import { getPublicJson } from './getPublicJson';

async function read(path: string) {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/${path}`,
    {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json' },
    },
  );
  return response;
}

export async function getEntityProfile(
  slug: string,
): Promise<EntityProfileResult> {
  if (!isEntitySlug(slug)) return { status: 'not-found' };
  try {
    const response = await read(`entities/${slug}`);
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'failed' };
    const result = entityProfileFromBody(await response.json());
    // An alias that names itself would redirect forever.
    return result.status === 'moved' && result.slug === slug
      ? { status: 'failed' }
      : result;
  } catch {
    return { status: 'failed' };
  }
}
export const loadEntityProfile = cache(getEntityProfile);

const lists = {
  'governance-actions': entityActionSchema,
  proposals: entityProposalSchema,
} as const;
type EntityList = keyof typeof lists;
type EntityListRow<L extends EntityList> = z.infer<(typeof lists)[L]>;
// The API's largest page; a longer list is read page by page, within a bound.
const allPageSize = 100;
const pageLimit = 20;

/** Every row of one of an entity's lists, for "All n governance actions / proposals". */
export async function getEntityList<L extends EntityList>(
  slug: string,
  list: L,
): Promise<EntityListRow<L>[]> {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const schema = z.object({
    data: z.array(lists[list]),
    totalPages: z.number().int().nonnegative(),
  });
  const rows: EntityListRow<L>[] = [];
  for (let page = 1; page <= pageLimit; page++) {
    const response = await read(
      `entities/${slug}/${list}?page=${page}&pageSize=${allPageSize}`,
    );
    if (!response.ok) throw new Error(`Entity ${list}: ${response.status}`);
    const body = schema.parse(await response.json());
    rows.push(...(body.data as EntityListRow<L>[]));
    if (page >= body.totalPages) break;
  }
  return rows;
}

// The directory API's fixed page size is 24; this bounds a sitemap read.
const slugPageLimit = 200;

/**
 * Every published profile slug, from the public directory API. A failed page
 * stops the read: the sitemap lists only profiles it has seen.
 */
export async function getEntitySlugs(): Promise<string[]> {
  const schema = z.object({
    data: z.array(z.object({ slug: z.string() })),
    totalPages: z.number().int().nonnegative(),
  });
  const slugs: string[] = [];
  for (let page = 1; page <= slugPageLimit; page++) {
    const body = await getPublicJson<z.infer<typeof schema>>(
      'entities',
      schema,
      { page: String(page) },
    );
    if (!body) break;
    slugs.push(...body.data.map((row) => row.slug).filter(isEntitySlug));
    if (page >= body.totalPages) break;
  }
  return slugs;
}
