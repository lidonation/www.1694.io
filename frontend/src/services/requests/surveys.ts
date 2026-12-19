import { urls } from '@/constants/urls';
import {
  type SurveyListState,
  surveyListRequest,
} from '@/lib/surveyListParams';
import type { z } from 'zod';
import {
  govtoolSurveyPage,
  type SurveyListRead,
  surveyListPage,
} from './surveys.contract';

type ReadOptions = { after?: string; signal?: AbortSignal; timeoutMs?: number };

/**
 * One page of surveys. A failed or malformed read is `unavailable`, never an
 * empty list. "Created by me" needs the browser's role cookies, so only that
 * read sends credentials; every other read is public and can run on the server.
 */
export function getSurveys(
  state: SurveyListState,
  options?: ReadOptions,
): Promise<SurveyListRead> {
  return readSurveys('surveys', state, surveyListPage, options);
}

export function getGovtoolSurveys(
  state: SurveyListState,
  options?: ReadOptions,
) {
  return readSurveys(
    'surveys/govtool',
    { ...state, source: undefined },
    govtoolSurveyPage,
    options,
  );
}

async function readSurveys<T>(
  path: string,
  state: SurveyListState,
  schema: z.ZodType<T>,
  { after, signal, timeoutMs = 10_000 }: ReadOptions = {},
): Promise<{ kind: 'ok'; data: T } | { kind: 'unavailable' }> {
  try {
    const base = urls.baseServerUrl.replace(/\/$/, '');
    if (!base) return { kind: 'unavailable' };
    const url = new URL(`${base}/${path}`, globalThis.location?.href);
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
    const parsed = schema.safeParse(await response.json());
    return parsed.success
      ? { kind: 'ok', data: parsed.data }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
