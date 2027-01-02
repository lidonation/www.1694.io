import { urls } from '@/constants/urls';
import { governanceActionDetailRecord } from './governanceActionDetail.contract';
import { actionWork } from './governanceActionWork.contract';
import { z } from 'zod';
import {
  ACTION_VOTES_PAGE_SIZE,
  type ActionListState,
  type ActionVotesState,
  writeActionListParams,
  writeActionVotesParams,
} from '@/lib/governanceActionParams';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  type ActionRead,
  type GovernanceActionFrameRecord,
  governanceActionsPage,
  governanceActionFrameRecord,
  governanceActionVotesPage,
} from './governanceActions.contract';

// Page-critical reads; long enough for a loaded backend to answer.
const READ_TIMEOUT_MS = 10_000;

async function read<T>(
  path: string,
  schema: z.ZodType<T>,
  params = new URLSearchParams(),
  signal?: AbortSignal,
  includeUpstreamStatus = false,
): Promise<ActionRead<T>> {
  try {
    const base = urls.baseServerUrl.replace(/\/$/, '');
    if (!base) return { kind: 'unavailable' };
    const url = new URL(`${base}${path}`);
    if (!['http:', 'https:'].includes(url.protocol))
      return { kind: 'unavailable' };
    url.search = params.toString();
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(READ_TIMEOUT_MS)])
        : AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (response.status === 404) return { kind: 'not-found' };
    if (!response.ok)
      return includeUpstreamStatus
        ? { kind: 'unavailable', upstreamStatus: response.status }
        : { kind: 'unavailable' };
    const parsed = schema.safeParse(await response.json());
    return parsed.success
      ? { kind: 'ok', data: parsed.data }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export const ACTION_LIST_PAGE_SIZE = 24;

export function getGovernanceActions(
  state: ActionListState,
  signal?: AbortSignal,
) {
  const params = writeActionListParams(state);
  params.set('pageSize', String(ACTION_LIST_PAGE_SIZE));
  return read('/governance-actions', governanceActionsPage, params, signal);
}

export async function getGovernanceAction(
  id: string,
  signal?: AbortSignal,
  { includeUpstreamStatus = false } = {},
): Promise<ActionRead<GovernanceActionFrameRecord>> {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return { kind: 'not-found' } as const;
  const result = await read(
    `/governance-actions/${canonical}`,
    governanceActionFrameRecord,
    undefined,
    signal,
    includeUpstreamStatus,
  );
  return result.kind === 'ok' && result.data.id !== canonical
    ? ({ kind: 'unavailable' } as const)
    : result;
}

export async function getGovernanceActionVotes(
  id: string,
  state: ActionVotesState,
  {
    signal,
    pageSize = ACTION_VOTES_PAGE_SIZE,
  }: { signal?: AbortSignal; pageSize?: number } = {},
) {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return { kind: 'not-found' } as const;
  const params = writeActionVotesParams(state);
  // API defaults to DReps, independently of the page's eligible-body default.
  params.set('body', state.body);
  params.set('pageSize', String(pageSize));
  const result = await read(
    `/proposals/${canonical}/votes`,
    governanceActionVotesPage,
    params,
    signal,
  );
  return result.kind === 'ok' && result.data.canonicalId !== canonical
    ? ({ kind: 'unavailable' } as const)
    : result;
}

export async function getGovernanceActionDetail(
  id: string,
  signal?: AbortSignal,
) {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return { kind: 'not-found' } as const;
  const result = await read(
    `/governance-actions/${canonical}`,
    governanceActionDetailRecord,
    undefined,
    signal,
  );
  return result.kind === 'ok' && result.data.id !== canonical
    ? ({ kind: 'unavailable' } as const)
    : result;
}

/** The public code work behind an enacted treasury withdrawal. */
export async function getGovernanceActionWork(
  id: string,
  signal?: AbortSignal,
) {
  const canonical = canonicalGovernanceActionId(id);
  if (!canonical) return { kind: 'not-found' } as const;
  return read(
    `/governance-actions/${canonical}/work`,
    actionWork,
    undefined,
    signal,
  );
}
