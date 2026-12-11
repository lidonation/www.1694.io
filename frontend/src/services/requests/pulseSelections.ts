import { z } from 'zod';
import { dRepPhraseProcessor } from '@/lib/utils';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { urls } from '@/constants/urls';
import type { PulseFilters } from '@/components/pulse/types';
import type {
  PulseSelection,
  ResolvedPulseFilters,
} from '@/components/pulse/filter.types';
const dreps = z.object({
  data: z.array(
    z.object({ view: z.string(), given_name: z.string().nullish() }),
  ),
});
const actions = z.array(
  z.object({ id: z.string(), title: z.string().nullable() }),
);
async function read(
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<unknown> {
  const url = new URL(`${urls.baseServerUrl.replace(/\/$/, '')}/${path}`);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url.toString(), {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
      : AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Search unavailable');
  return response.json();
}
async function drepMatches(
  text: string,
  signal?: AbortSignal,
): Promise<PulseSelection[]> {
  const result = dreps.parse(
    await read(
      'dreps',
      { s: dRepPhraseProcessor(text), perPage: '10', includeRetired: 'true' },
      signal,
    ),
  );
  return result.data
    .slice(0, 10)
    .map((x) => ({ kind: 'drep', id: x.view, label: x.given_name || x.view }));
}
async function actionMatches(
  text: string,
  signal?: AbortSignal,
): Promise<PulseSelection[]> {
  const result = actions.parse(
    await read(
      'proposals',
      { query: canonicalGovernanceActionId(text) ?? text },
      signal,
    ),
  );
  return result
    .slice(0, 10)
    .map((x) => ({ kind: 'action', id: x.id, label: x.title || x.id }));
}
export async function searchPulseSelections(
  query: string,
  signal?: AbortSignal,
): Promise<PulseSelection[]> {
  const text = query.trim().slice(0, 128);
  if (!text) return [];
  const [d, a] = await Promise.all([
    drepMatches(text, signal),
    actionMatches(text, signal),
  ]);
  return [...d, ...a];
}
export async function resolvePulseFilters(
  input: PulseFilters,
  signal?: AbortSignal,
): Promise<ResolvedPulseFilters> {
  const filters = { ...input };
  const selections: PulseSelection[] = [];
  await Promise.all(
    (['drep', 'action'] as const).map(async (kind) => {
      const id = input[kind];
      if (!id) return;
      // Only an exact stored ID is URL state; fuzzy name matches are suggestions.
      const matches = await (kind === 'drep'
        ? drepMatches(id, signal)
        : actionMatches(id, signal));
      const identity = (value: string) =>
        kind === 'drep'
          ? dRepPhraseProcessor(value)
          : (canonicalGovernanceActionId(value) ?? value);
      const match = matches.find((x) => identity(x.id) === identity(id));
      if (match) {
        selections.push(match);
        filters[kind] = match.id;
      } else delete filters[kind];
    }),
  );
  if (filters.type || filters.action) filters.category = 'va';
  return {
    filters,
    selections: selections.sort((a, b) => a.kind.localeCompare(b.kind)),
  };
}
