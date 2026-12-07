import { afterEach, expect, test, vi } from 'vitest';
import {
  closeDispute,
  decideClaim,
  decidePlutus,
  getReviewCounts,
  listClaims,
  listPlutus,
  readChanges,
  readClaim,
  readPlutus,
  reviewConflict,
  reviewNotFound,
  saveChanges,
} from '@/services/requests/reviewer';
import {
  changes,
  claim,
  claimId,
  counts,
  disputeId,
  otherPlutusId,
  plutus,
  plutusId,
} from '../fixtures/review';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const page = (data: unknown[], totalPages: number) => ({
  data,
  totalItems: data.length,
  currentPage: 1,
  itemsPerPage: 24,
  totalPages,
  totalChanges: data.length,
});
afterEach(() => vi.unstubAllGlobals());

test('counts, claims and a claim parse the #614 answers', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json(counts))
    .mockResolvedValueOnce(json(page([claim], 2)))
    .mockResolvedValueOnce(json(claim));
  vi.stubGlobal('fetch', fetch);
  expect(await getReviewCounts()).toEqual(counts);
  expect(await listClaims(1)).toEqual({ data: [claim], next: true });
  expect(await readClaim(claimId)).toEqual(claim);
  expect(
    fetch.mock.calls.map(([url]) => new URL(url, 'http://api.test').pathname),
  ).toEqual([
    '/entity-review/queues',
    '/entity-review/claims',
    `/entity-review/claims/${claimId}`,
  ]);
  for (const [, init] of fetch.mock.calls)
    expect(init).toMatchObject({ credentials: 'include', cache: 'no-store' });
});

test('one entity’s changes are found by walking the queue, and are null once nothing waits', async () => {
  const other = {
    ...changes,
    entity: { ...changes.entity, slug: 'lumen-docs' },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json(page([other], 2)))
    .mockResolvedValueOnce(json(page([changes], 2)))
    .mockResolvedValueOnce(json(page([other], 1)));
  vi.stubGlobal('fetch', fetch);
  expect(await readChanges('kijani-labs')).toEqual(changes);
  expect(
    fetch.mock.calls.map(([url]) => new URL(url, 'http://api.test').search),
  ).toEqual(['?page=1&pageSize=100', '?page=2&pageSize=100']);
  expect(await readChanges('kijani-labs')).toBeNull();
  await expect(readChanges('../x')).rejects.toSatisfy(reviewNotFound);
});

test('decisions post to their routes; 404 is not found and 409 a conflict', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json({}))
    .mockResolvedValueOnce(json({}))
    .mockResolvedValueOnce(json({}))
    .mockResolvedValueOnce(json({}, 404))
    .mockResolvedValueOnce(json({}, 409));
  vi.stubGlobal('fetch', fetch);
  await decideClaim(claimId, { decision: 'decline', reason: 'No code' });
  await closeDispute(disputeId, { changed: true, words: 'Revoked.' });
  await saveChanges('ent_kijani', [{ id: 'c1', decision: 'approve' }]);
  const calls = fetch.mock.calls.map(([url, init]) => [
    new URL(url, 'http://api.test').pathname,
    init.method,
    JSON.parse(init.body),
  ]);
  expect(calls).toEqual([
    [
      `/entity-review/claims/${claimId}/decide`,
      'POST',
      { decision: 'decline', reason: 'No code' },
    ],
    [
      `/entity-review/disputes/${disputeId}/close`,
      'POST',
      { changed: true, words: 'Revoked.' },
    ],
    [
      '/entity-review/details/entities/ent_kijani/decisions',
      'POST',
      { changes: [{ id: 'c1', decision: 'approve' }] },
    ],
  ]);
  await expect(getReviewCounts()).rejects.toSatisfy(reviewNotFound);
  await expect(decideClaim(claimId, { decision: 'approve' })).rejects.toSatisfy(
    reviewConflict,
  );
  await expect(readClaim('not-a-uuid')).rejects.toSatisfy(reviewNotFound);
});

test('Plutus scripts: the list, one item and both decisions, on the #520 routes', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(json([plutus]))
    .mockResolvedValueOnce(json(plutus))
    .mockResolvedValueOnce(json({ id: plutusId, decision: 'published' }))
    .mockResolvedValueOnce(json({ id: plutusId, decision: 'refused' }));
  vi.stubGlobal('fetch', fetch);
  expect(await listPlutus()).toEqual([plutus]);
  expect(await readPlutus(plutusId)).toEqual(plutus);
  await decidePlutus(plutusId, { decision: 'publish' });
  await decidePlutus(plutusId, { decision: 'refuse', reason: 'Two keys' });
  expect(
    fetch.mock.calls.map(([url, init]) => [
      new URL(url, 'http://api.test').pathname,
      init?.method ?? 'GET',
      init?.body,
    ]),
  ).toEqual([
    ['/entity-review/plutus', 'GET', undefined],
    [`/entity-review/plutus/${plutusId}`, 'GET', undefined],
    [
      `/entity-review/plutus/${plutusId}/decision`,
      'POST',
      JSON.stringify({ decision: 'publish' }),
    ],
    [
      `/entity-review/plutus/${plutusId}/decision`,
      'POST',
      JSON.stringify({ decision: 'refuse', reason: 'Two keys' }),
    ],
  ]);
});

test('a Plutus item that is not the one asked for, or not https to the explorer, fails closed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json({ ...plutus, id: otherPlutusId })),
  );
  await expect(readPlutus(plutusId)).rejects.toThrow('does not match');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      json({
        ...plutus,
        script: { ...plutus.script, explorerUrl: 'javascript:alert(1)' },
      }),
    ),
  );
  await expect(readPlutus(plutusId)).rejects.toThrow();
  // An action index the metadata cannot carry (0 to 255) is not a real action.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      json({
        ...plutus,
        action: { ...plutus.action, ref: `${'a'.repeat(64)}#256` },
      }),
    ),
  );
  await expect(readPlutus(plutusId)).rejects.toThrow();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(readPlutus('../claims')).rejects.toMatchObject({ status: 404 });
  await expect(
    decidePlutus('not-an-id', { decision: 'publish' }),
  ).rejects.toMatchObject({ status: 404 });
  expect(fetch).not.toHaveBeenCalled();
});
