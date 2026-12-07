import { z } from 'zod';
import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  claimCodeSchema,
  ownClaimSchema,
  type ClaimInput,
} from '@/lib/entityClaim';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { endedManagerSchema } from '@/hooks/entityOwnership.types';

export class ClaimRequestError extends Error {
  constructor(
    public status: number,
    public fields: string[] = [],
  ) {
    super('Claim request failed');
  }
}
async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  authenticated = true,
): Promise<T> {
  const generation = sessionGeneration();
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}${path}`,
    {
      method: body === undefined ? 'GET' : 'POST',
      credentials: authenticated ? 'include' : 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  if (authenticated && response.status === 401) endSession(generation);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const fields = z
      .object({ issues: z.array(z.object({ path: z.string() })) })
      .safeParse(data);
    throw new ClaimRequestError(
      response.status,
      fields.success ? fields.data.issues.map((issue) => issue.path) : [],
    );
  }
  return schema.parse(data);
}
function entity(slug: string) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity');
  return `/entities/${slug}/claims`;
}
function claim(id: string) {
  return `/entity-claims/${z.uuid().parse(id)}`;
}
export const issueClaimCode = (slug: string) =>
  request(`${entity(slug)}/code`, claimCodeSchema, {});
export const submitClaim = (slug: string, input: ClaimInput, locale?: string) =>
  request(entity(slug), ownClaimSchema, { ...input, locale });
export const readClaim = (id: string) => request(claim(id), ownClaimSchema);
export const resendClaim = (id: string) =>
  request(`${claim(id)}/resend`, z.object({ sent: z.literal(true) }), {});
export const confirmClaim = (id: string, token: string) =>
  request(
    `${claim(id)}/confirm`,
    z.object({ confirmed: z.literal(true) }),
    {
      token: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(token),
    },
    false,
  );
/** The signed-in manager stops managing; the server decides who may. */
export const stopManaging = (slug: string) => {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity');
  return request(`/entities/${slug}/managers/me/leave`, endedManagerSchema, {});
};
