import { afterEach, expect, test, vi } from 'vitest';
import {
  getPulseFigures,
  isPulseFigures,
} from '@/services/requests/getPulseFigures';
const figures = {
  epoch: 594,
  sourceUpdatedAt: null,
  votes: { total: 12, yes: 8, no: 2, abstain: 2 },
  delegations: { count: 20, dreps: 7, lovelace: '900719925474099312345678' },
  notes: { count: 4, dreps: 4 },
};
afterEach(() => vi.unstubAllGlobals());
test('uses the unfiltered route without credentials and preserves exact lovelace', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => figures });
  vi.stubGlobal('fetch', fetcher);
  const signal = new AbortController().signal;
  expect(await getPulseFigures(signal)).toEqual(figures);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/misc\/activity\/figures$/);
  expect(options).toMatchObject({
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
});
test.each([
  null,
  {},
  { ...figures, votes: { total: 13, yes: 8, no: 2, abstain: 2 } },
  { ...figures, votes: { total: 12, yes: 8, no: null, abstain: null } },
  { ...figures, votes: { total: -1, yes: null, no: null, abstain: null } },
  {
    ...figures,
    delegations: { ...figures.delegations, lovelace: 9007199254740992 },
  },
  { ...figures, sourceUpdatedAt: 'bad' },
  { ...figures, notes: { count: -1, dreps: 4 } },
])('rejects malformed or inexact figures: %j', (value) =>
  expect(isPulseFigures(value)).toBe(false),
);
test('accepts a vote total whose choices are unknown, never as zero choices', () => {
  const total = {
    ...figures,
    votes: { total: 12, yes: null, no: null, abstain: null },
  };
  expect(isPulseFigures(total)).toBe(true);
});
test('does not expose malformed data as a zero-activity success', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
  );
  await expect(getPulseFigures(new AbortController().signal)).rejects.toThrow(
    'Invalid figures',
  );
});

test('accepts delegation figures whose DReps and stake the gateway does not serve yet', () => {
  expect(
    isPulseFigures({
      ...figures,
      delegations: { count: 20, dreps: null, lovelace: null },
    }),
  ).toBe(true);
  expect(
    isPulseFigures({
      ...figures,
      delegations: { count: null, dreps: null, lovelace: null },
    }),
  ).toBe(false);
});
