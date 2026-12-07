import { afterEach, expect, test, vi } from 'vitest';
import {
  closeDispute,
  decideClaim,
  getReviewCounts,
  listClaims,
  readChanges,
  readClaim,
  reviewConflict,
  reviewNotFound,
  saveChanges,
} from '@/services/requests/reviewer';
import { changes, claim, claimId, counts, disputeId } from '../fixtures/review';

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
