import {
  type SurveyListState,
  surveyListRequest,
} from '@/lib/surveyListParams';
import { type SurveyListRead, surveyListPage } from './surveys.contract';

/**
 * One page of surveys. A failed or malformed read is `unavailable`, never an
 * empty list. "Created by me" needs the browser's role cookies, so only that
 * read sends credentials; every other read is public and can run on the server.
 */
export async function getSurveys(
  state: SurveyListState,
  {
    after,
    signal,
    timeoutMs = 10_000,
  }: { after?: string; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<SurveyListRead> {
  try {
    const base = process.env.NEXT_PUBLIC_BASE_URL_API?.replace(/\/$/, '');
    if (!base) return { kind: 'unavailable' };
    const url = new URL(`${base}/surveys`, globalThis.location?.href);
    if (!['http:', 'https:'].includes(url.protocol))
      return { kind: 'unavailable' };
    url.search = surveyListRequest(state, after).toString();
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: state.mine ? 'include' : 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { kind: 'unavailable' };
    const parsed = surveyListPage.safeParse(await response.json());
    return parsed.success
      ? { kind: 'ok', data: parsed.data }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
