import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it, vi } from 'vitest';
import { canonicalActionId } from '../governance/action-id';
import { DrepReplyService } from './drep-reply.service';

const author = DRep.new_key_hash(Ed25519KeyHash.from_hex('a'.repeat(56)));
const action = `${'0'.repeat(64)}#0`;

function setup(votes: () => Promise<unknown>) {
  const query = vi.fn(async (sql: string) =>
    sql.includes('INSERT')
      ? [{ id: 'r1', text: 'hi' }]
      : [{ id: 'r1', action, text: 'hi' }],
  );
  const chain = { readGatewayGovernance: vi.fn(votes) };
  const gateway = {
    byIds: vi.fn().mockRejectedValue(new Error('gateway down')),
  };
  const service = new DrepReplyService(
    { query } as never,
    chain as never,
    gateway as never,
    { rollback: vi.fn() } as never,
  );
  return { service, chain, query };
}

describe('Voting Center replies on the gateway', () => {
  it('lets a DRep reply after the gateway shows their vote, without the sync tables', async () => {
    const { service, chain, query } = setup(() =>
      Promise.resolve({ data: [{ vote: 'Abstain' }] }),
    );
    await expect(
      service.post(author.to_bech32(false), action, 'hi'),
    ).resolves.toEqual({ id: 'r1', text: 'hi' });
    expect(chain.readGatewayGovernance).toHaveBeenCalledWith('votes', {
      voter_role: 'drep',
      voter: author.to_bech32(true),
      proposal: canonicalActionId(action),
      limit: 100,
    });
    expect(
      query.mock.calls.some(([sql]) => /proposal_votes|proposals/.test(sql)),
    ).toBe(false);
  });

  it('refuses a DRep without a vote and answers 503 when votes cannot be read', async () => {
    await expect(
      setup(() => Promise.resolve({ data: [] })).service.post(
        author.to_bech32(false),
        action,
        'hi',
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      setup(() => Promise.reject(new Error('offline'))).service.post(
        author.to_bech32(false),
        action,
        'hi',
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('keeps the replies when action titles cannot be read', async () => {
    const { service } = setup(() => Promise.resolve({ data: [] }));
    await expect(service.record(author.to_bech32(true), 1)).resolves.toEqual({
      replies: [{ id: 'r1', action, text: 'hi', title: null }],
      hasMore: false,
    });
  });
});
