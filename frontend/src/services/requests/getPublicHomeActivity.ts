import { urls } from '@/constants/urls';
import { homeActivityResponse } from '@/lib/homeActivityResponse';
import {
  HOME_ACTIVITY_LIMIT,
  HOME_DELEGATION_MIN_ADA,
  type ActivityPage,
} from '../../../types/activity';

export async function getPublicHomeActivity(): Promise<
  ActivityPage | undefined
> {
  try {
    const url = new URL(
      `${urls.baseServerUrl.replace(/\/$/, '')}/misc/activity`,
    );
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    url.searchParams.set('limit', String(HOME_ACTIVITY_LIMIT));
    url.searchParams.set('minDelegationAda', String(HOME_DELEGATION_MIN_ADA));
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (!response.ok) return undefined;
    const parsed = homeActivityResponse.safeParse(await response.json());
    return parsed.success ? (parsed.data as ActivityPage) : undefined;
  } catch {
    return undefined;
  }
}
