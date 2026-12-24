import { afterEach, expect, test, vi } from 'vitest';
import {
  listReviewEntities,
  readReviewEntity,
  endReviewEntityRelation,
} from '@/services/requests/reviewEntities';
import {
  reviewEntityDetail,
  entitiesPage,
  actionRef,
  linkId,
  linkedDRepId,
} from '../fixtures/reviewEntities';
import { claimId } from '../fixtures/review';

afterEach(() => vi.unstubAllGlobals());
test('look-up parses the API shapes, pages and encodes the search', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(entitiesPage))
    .mockResolvedValueOnce(Response.json(reviewEntityDetail));
  vi.stubGlobal('fetch', fetch);
  expect(await listReviewEntities('Tools & Co', 1)).toEqual({
    data: entitiesPage.data,
    next: false,
  });
  expect(
    new URL(fetch.mock.calls[0][0], 'https://test').searchParams.get('q'),
  ).toBe('Tools & Co');
  expect(await readReviewEntity('open-ledger-tools')).toEqual(
    reviewEntityDetail,
  );
  expect(fetch.mock.calls[1][1]).toMatchObject({
    cache: 'no-store',
    credentials: 'include',
    redirect: 'error',
  });
});
test('each decision posts only the trimmed reason to its exact backend route', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  for (const [kind, id] of [
    ['revoke', linkId],
    ['remove', claimId],
    ['untie', actionRef],
    ['unlink', linkedDRepId],
  ] as const)
    await endReviewEntityRelation(
      'ent_open_ledger',
      { kind, id },
      '  Raised in a dispute.  ',
    );
  expect(
    fetch.mock.calls.map(([url, init]) => [
      new URL(url, 'https://test').pathname,
      JSON.parse(init.body),
    ]),
  ).toEqual([
    [
      `/entity-review/entities/ent_open_ledger/wallet-links/${linkId}/revoke`,
      { reason: 'Raised in a dispute.' },
    ],
    [
      `/entity-review/entities/ent_open_ledger/managers/${claimId}/remove`,
      { reason: 'Raised in a dispute.' },
    ],
    [
      `/entity-review/entities/ent_open_ledger/actions/${encodeURIComponent(actionRef)}/untie`,
      { reason: 'Raised in a dispute.' },
    ],
    [
      `/entity-review/entities/ent_open_ledger/dreps/${linkedDRepId}/unlink`,
      { reason: 'Raised in a dispute.' },
    ],
  ]);
});
test('invalid slugs and empty reasons never send; malformed details fail closed', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      ...reviewEntityDetail,
      managers: [{ claimId: 'not-an-id' }],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  await expect(readReviewEntity('../other')).rejects.toThrow();
  await expect(
    endReviewEntityRelation(
      'ent_open_ledger',
      { kind: 'revoke', id: linkId },
      '   ',
    ),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  await expect(readReviewEntity('open-ledger-tools')).rejects.toThrow();
});
