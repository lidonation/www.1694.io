import { afterEach, expect, test, vi } from 'vitest';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import {
  tieActionId,
  tieActionTitle,
  submitTieRequest,
  listPendingTies,
} from '@/services/requests/actionTies';
const id = canonicalGovernanceActionId('a'.repeat(64) + '#1')!;
afterEach(() => vi.unstubAllGlobals());
test('accepts a canonical ID or a localized 1694.io action address, not an arbitrary URL or broken ID', () => {
  expect(tieActionId(id)).toBe(id);
  for (const host of ['1694.io', 'www.1694.io', 'preview.1694.io'])
    expect(
      tieActionId(`https://${host}/en/cardano-governance-actions/${id}`),
    ).toBe(id);
  for (const value of [
    `https://evil.test/en/cardano-governance-actions/${id}`,
    `https://1694.io/learn/${id}`,
    'gov_action1bad',
    `https://1694.io.evil.test/cardano-governance-actions/${id}`,
    `https://1694.io:8443/cardano-governance-actions/${id}`,
  ])
    expect(tieActionId(value)).toBeNull();
});
test('private submission and pending read use the manager route; evidence is HTTPS without credentials', async () => {
  const row = {
    id: '12345678-1234-4234-8234-123456789012',
    submittedAt: '2026-12-07T10:00:00Z',
    action: { ref: 'a'.repeat(64) + '#1', id, title: 'Training' },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(row))
    .mockResolvedValueOnce(Response.json([row]));
  vi.stubGlobal('fetch', fetch);
  expect(
    await submitTieRequest('kijani-labs', {
      actionId: id,
      statement: 'Our work',
      evidenceUrl: 'https://example.test/proof',
    }),
  ).toEqual(row);
  expect(await listPendingTies('kijani-labs')).toEqual([row]);
  expect(fetch.mock.calls[0]).toMatchObject([
    '/entities/kijani-labs/tie-requests',
    { method: 'POST', credentials: 'include', cache: 'no-store' },
  ]);
  for (const url of ['http://example.test', 'https://user:pass@example.test'])
    await expect(
      submitTieRequest('kijani-labs', {
        actionId: id,
        statement: 'Our work',
        evidenceUrl: url,
      }),
    ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('reviewer reads and writes stay private, validate IDs, and check the returned identity', async () => {
  const { listTies, readTie, decideTie } =
    await import('@/services/requests/actionTies');
  const { kijani } = await import('../fixtures/review');
  const requestId = '12345678-1234-4234-8234-123456789012';
  const row = {
    id: requestId,
    submittedAt: '2026-12-07T10:00:00Z',
    entity: kijani,
    action: {
      ref: 'a'.repeat(64) + '#1',
      id,
      title: 'Training',
      kind: null,
      submittedAt: null,
      authors: [],
      tiedEntities: [],
    },
    statement: 'Our work',
    evidenceUrl: null,
    chain: { returnAddress: null, linkInForce: false },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(Response.json(row))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(
      Response.json({ ...row, id: '23456789-1234-4234-8234-123456789012' }),
    );
  vi.stubGlobal('fetch', fetch);
  expect(await listTies()).toEqual([{ ...row, kind: 'action' }]);
  expect(await readTie(requestId)).toEqual({ ...row, kind: 'action' });
  await decideTie(requestId, {
    decision: 'refuse',
    reason: ' Not their work ',
  });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    decision: 'refuse',
    reason: 'Not their work',
  });
  await expect(readTie(requestId)).rejects.toThrow(
    'Review response does not match',
  );
  await expect(readTie('../x')).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(4);
});

test('an action is named by its trimmed title, or by its ID when the title is blank', () => {
  expect(tieActionTitle({ id, title: ' Training ' })).toBe('Training');
  for (const title of [null, '', '   '])
    expect(tieActionTitle({ id, title })).toBe(id);
});
