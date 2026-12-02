import { expect, it, vi } from 'vitest';
import { responseIdentities } from './response-identity';
it('looks up completed live claims in a batch and marks the original author, not the current caller', async () => {
  const query = vi.fn().mockResolvedValue([
    { stakeKey: 'stake_author', id: 7, voterId: 'drep_author', isAuthor: true },
    { stakeKey: 'stake_reader', id: null, voterId: null, isAuthor: false },
  ]);
  const result = await responseIdentities(
    { query } as never,
    ['stake_author', 'stake_reader'],
    9,
  );
  expect(query).toHaveBeenCalledOnce();
  const [sql, args] = query.mock.calls[0];
  expect(args).toEqual([['stake_author', 'stake_reader'], 9]);
  expect(sql).toContain('d."deletedAt" IS NULL');
  expect(sql).toContain("NULLIF(s.drep_bech32,'') IS NOT NULL");
  expect(sql).toContain('NULLIF(s."voterId",\'\') IS NOT NULL');
  expect(result.get('stake_author')).toEqual({
    isAuthor: true,
    claimedProfile: { id: 7, voterId: 'drep_author' },
  });
  expect(result.get('stake_reader')).toEqual({
    isAuthor: false,
    claimedProfile: null,
  });
});
it('does not query for an empty page', async () => {
  const query = vi.fn();
  expect(await responseIdentities({ query } as never, [], 9)).toEqual(
    new Map(),
  );
  expect(query).not.toHaveBeenCalled();
});
