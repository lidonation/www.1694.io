import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  entityDisputeSchema,
  disputeReceiptSchema,
  type EntityDisputeInput,
  type EntityDisputeResult,
} from '@/lib/entityDispute';

function retrySeconds(value: unknown): number | null {
  let number = NaN;
  if (typeof value === 'number') number = value;
  else if (typeof value === 'string' && /^\d+$/.test(value))
    number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

export function entityDisputeEndpoint(slug: string): string {
  return `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/disputes`;
}

export async function postEntityDispute(
  slug: string,
  input: EntityDisputeInput,
  locale?: string,
): Promise<EntityDisputeResult> {
  const parsed = entityDisputeSchema.safeParse(input);
  if (!isEntitySlug(slug) || !parsed.success) return { status: 'failed' };
  try {
    const response = await fetch(entityDisputeEndpoint(slug), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...parsed.data, locale }),
    });
    if (response.status === 429) {
      const body = await response.json().catch(() => null);
      return {
        status: 'rate-limited',
        retryAfterSeconds:
          retrySeconds(body?.retryAfterSeconds) ??
          retrySeconds(response.headers.get('Retry-After')),
      };
    }
    if (response.status !== 201) return { status: 'failed' };
    const receipt = disputeReceiptSchema.safeParse(await response.json());
    return receipt.success
      ? { status: 'sent', reference: receipt.data.reference }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
