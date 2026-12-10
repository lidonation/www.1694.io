import { describe, expect, it } from 'vitest';
import { proposalVotesQuerySchema } from './proposal-votes.schemas';
import { resolveActionId } from './proposal-votes.service';
import { bech32 } from 'bech32';
describe('action vote contract', () => {
  it('defaults to ten DReps, largest power first; supports the five-row card', () => {
    expect(proposalVotesQuerySchema.parse({})).toMatchObject({
      body: 'dreps',
      page: 1,
      pageSize: 10,
      sort: 'power',
    });
    expect(proposalVotesQuerySchema.parse({ pageSize: '5' }).pageSize).toBe(5);
  });
  it('names the refused control character in the search error', () => {
    const result = proposalVotesQuerySchema.safeParse({ q: 'a\tb' });
    expect(result.error?.issues[0]?.message).toBe(
      'Search cannot contain control characters',
    );
  });
  it('accepts the longest search the gateway serves, trimmed', () => {
    const q = 'x'.repeat(128);
    expect(proposalVotesQuerySchema.parse({ q: ` ${q} ` }).q).toBe(q);
  });
  it.each([
    { body: 'x' },
    { vote: 'did_not_vote' },
    { sort: 'random' },
    { page: '0' },
    { pageSize: '101' },
    { page: ['1', '2'] },
    { q: ['x'] },
    { q: 'x'.repeat(129) },
    { q: 'a\u0000b' },
  ])('rejects malformed queries %j', (q) => {
    expect(proposalVotesQuerySchema.safeParse(q).success).toBe(false);
  });
  it('resolves all three action ID forms without inventing unknown IDs', () => {
    const hash = 'ab'.repeat(32);
    expect(resolveActionId(hash)).toBe(`${hash}#0`);
    expect(resolveActionId(`${hash}#12`)).toBe(`${hash}#12`);
    expect(
      resolveActionId(
        bech32.encode(
          'gov_action',
          bech32.toWords(
            Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([12])]),
          ),
          128,
        ),
      ),
    ).toBe(`${hash}#12`);
    expect(() => resolveActionId('unknown')).toThrow();
  });
});
