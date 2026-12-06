import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  detailGroupsSchema,
  detailQueueFromGroups,
  entityDetailFields,
  entityDetailsSchema,
  type DetailErrors,
  type DetailQueue,
  type DetailsPatch,
  type EntityDetailField,
  type EntityDetails,
} from '@/lib/entityDetails';

const api = (path: string) => `${urls.baseServerUrl.replace(/\/$/, '')}${path}`;
const request = (path: string, init: RequestInit, timeout = 15_000) =>
  fetch(api(path), {
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    ...init,
    signal: init.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(timeout)])
      : AbortSignal.timeout(timeout),
    headers: { Accept: 'application/json', ...init.headers },
  });

export class EntityDetailsError extends Error {
  constructor(readonly status: number) {
    super(`Entity details request failed with ${status}`);
  }
}

/** The manager's own read: what the public sees and every change asked for. */
export async function getEntityDetails(
  slug: string,
  signal?: AbortSignal,
): Promise<EntityDetails> {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await request(`/entities/${slug}/details`, { signal });
  if (!response.ok) throw new EntityDetailsError(response.status);
  return entityDetailsSchema.parse(await response.json());
}

export type SaveDetailsResult =
  | { status: 'saved' }
  | { status: 'invalid'; errors: DetailErrors }
  | { status: 'failed' };

function fieldErrors(body: unknown): DetailErrors {
  const errors: DetailErrors = {};
  const issues = (body as { issues?: unknown })?.issues;
  if (!Array.isArray(issues)) return errors;
  for (const issue of issues) {
    const path = String((issue as { path?: unknown })?.path ?? '');
    const name = path.split('.').pop() as EntityDetailField;
    if ((entityDetailFields as readonly string[]).includes(name))
      errors[name] = 'refused';
  }
  return errors;
}

/** One save: text alone as JSON, a logo with its rights statement as a form. */
export async function saveEntityDetails(
  slug: string,
  patch: DetailsPatch,
  logo: File | null,
): Promise<SaveDetailsResult> {
  if (!isEntitySlug(slug)) return { status: 'failed' };
  let body: BodyInit;
  const headers: Record<string, string> = {};
  if (logo) {
    const form = new FormData();
    for (const [name, value] of Object.entries(patch)) form.append(name, value);
    form.append('logoRights', 'true');
    form.append('logo', logo, logo.name || 'logo.png');
    body = form;
  } else {
    body = JSON.stringify(patch);
    headers['Content-Type'] = 'application/json';
  }
  try {
    const response = await request(
      `/entities/${slug}/details`,
      { method: 'PATCH', headers, body },
      60_000,
    );
    if (response.ok) return { status: 'saved' };
    if (response.status === 400 || response.status === 413) {
      const errors = fieldErrors(await response.json().catch(() => null));
      if (response.status === 413) errors.logo = 'logoSize';
      if (Object.keys(errors).length) return { status: 'invalid', errors };
    }
    return { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export type DetailQueueResult =
  | { status: 'found'; queue: DetailQueue }
  | { status: 'not-found' }
  | { status: 'failed' };

/** Changes waiting for a person at Lido Nation; anyone else gets not found. */
export async function getDetailQueue(
  page: number,
  signal?: AbortSignal,
): Promise<DetailQueueResult> {
  try {
    const response = await request(
      `/entity-review/details?page=${page}&pageSize=24`,
      { signal },
    );
    if (response.status === 404 || response.status === 401)
      return { status: 'not-found' };
    if (!response.ok) return { status: 'failed' };
    const parsed = detailGroupsSchema.safeParse(await response.json());
    return parsed.success
      ? { status: 'found', queue: detailQueueFromGroups(parsed.data) }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export type DetailDecision =
  { decision: 'approve' } | { decision: 'decline'; reason: string };
export type DecideResult = 'decided' | 'gone' | 'not-found' | 'failed';

export async function decideDetailChange(
  id: string,
  input: DetailDecision,
): Promise<DecideResult> {
  try {
    const response = await request(
      `/entity-review/details/${encodeURIComponent(id)}/decide`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    if (response.ok) return 'decided';
    if (response.status === 409) return 'gone';
    if (response.status === 404 || response.status === 401) return 'not-found';
    return 'failed';
  } catch {
    return 'failed';
  }
}

/** Where the API serves an uploaded logo; curated logos are site assets. */
export const entityLogoSource = (path: string) =>
  path.startsWith('/entity-logos/') ? api(path) : path;
