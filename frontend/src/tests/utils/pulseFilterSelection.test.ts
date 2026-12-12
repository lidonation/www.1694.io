import { bech32 } from 'bech32';
import { pulseFilters } from '@/lib/pulse';
import { afterEach, expect, test, vi } from 'vitest';
import {
  searchPulseSelections,
  resolvePulseFilters,
} from '@/services/requests/pulseSelections';
import { pulseCategoryUrl } from '@/lib/pulseFilterAddress';
afterEach(() => vi.unstubAllGlobals());
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://example.test' },
}));
const mock = (dreps: unknown[], actions: unknown[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url.includes('/dreps?') ? { data: dreps } : actions),
    })),
  );
test('matches names through both public endpoints, retaining canonical IDs and nullable titles', async () => {
  mock(
    [{ view: 'drep1alice', given_name: 'Alice' }],
    [{ id: 'action1', title: null }],
  );
  expect(await searchPulseSelections('alice')).toEqual([
    { kind: 'drep', id: 'drep1alice', label: 'Alice' },
    { kind: 'action', id: 'action1', label: 'action1' },
  ]);
  const calls = vi.mocked(fetch).mock.calls;
  expect(String(calls[0][0])).toContain('s=alice');
  expect(String(calls[1][0])).toContain('query=alice');
  expect(calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
});
test('unknown identities are ignored, never used as activity filters', async () => {
  mock([], []);
  expect(
    await resolvePulseFilters({
      type: 'info_action',
      drep: 'unknown',
      action: 'missing',
    }),
  ).toMatchObject({
    filters: { type: 'info_action', category: 'va' },
    selections: [],
  });
});
test('exact ID resolution does not substitute the first fuzzy match', async () => {
  mock([{ view: 'drep1other', given_name: 'Similar' }], []);
  expect((await resolvePulseFilters({ drep: 'drep1alice' })).filters).toEqual(
    {},
  );
});
test('shared category URL handling removes position without disturbing other filters', () => {
  const url = pulseCategoryUrl(
    new URL(
      'https://example.com/pulse?at=old&type=info_action&drep=drep1alice',
    ),
    ['va'],
  );
  expect(url.searchParams.get('category')).toBe('va');
  expect(url.searchParams.has('at')).toBe(false);
  expect(url.searchParams.get('drep')).toBe('drep1alice');
});

test('ignoring an unknown action preserves an explicit Votes-only category', async () => {
  mock([], []);
  expect(
    (await resolvePulseFilters({ category: 'va', action: 'missing' })).filters,
  ).toEqual({ category: 'va' });
});

test('raw URL parsing does not let an unknown action override explicit kind state', () => {
  const raw = pulseFilters(
    new URLSearchParams('category=n&action=missing'),
    false,
  );
  expect(raw).toEqual({ category: 'n', action: 'missing' });
});
test('DRep ID aliases resolve to the stored ID, not a fuzzy match', async () => {
  const bytes = Array(28).fill(1);
  const legacy = bech32.encode('drep', bech32.toWords(bytes), 128);
  const modern = bech32.encode('drep', bech32.toWords([0x22, ...bytes]), 128);
  mock([{ view: modern, given_name: 'Ada' }], []);
  const result = await resolvePulseFilters({ drep: legacy });
  expect(result.filters.drep).toBe(modern);
  expect(result.selections[0].id).toBe(modern);
});
test('a failed ID lookup rejects rather than pretending the identity is unknown', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false })),
  );
  await expect(resolvePulseFilters({ drep: 'drep1alice' })).rejects.toThrow(
    'Search unavailable',
  );
});
