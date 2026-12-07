import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  entityDetailFields,
  entityDetailsSchema,
  type DetailErrors,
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

/** A logo a manager uploaded, which the API serves; curated logos are site assets. */
export const isUploadedLogo = (path: string) =>
  path.startsWith('/entity-logos/');
/** Where the API serves an uploaded logo; curated logos are site assets. */
export const entityLogoSource = (path: string) =>
  isUploadedLogo(path) ? api(path) : path;
