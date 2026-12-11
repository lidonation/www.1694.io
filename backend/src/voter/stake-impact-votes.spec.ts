import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import { canonicalActionId } from 'src/governance/action-id';
import { readStakeImpactVotes } from './stake-impact-votes';

const drepId = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${'ab'.repeat(28)}`, 'hex')),
);
const row = (index: number) => ({
  drep_id: drepId,
  proposal_id: canonicalActionId(`${'a'.repeat(64)}#${index}`),
  vote: 'yes',
  slot: 30,
  epoch: 5,
  block_time: '2026-01-01T00:00:00Z',
  tx_hash: 'b'.repeat(64),
  cert_index: 2,
  replaced_vote: null,
});
const page = (
  index: number,
  total: number,
  data: ReturnType<typeof row>[],
) => ({
  slot: 45,
  block_height: 10,
  data,
  pagination: {
    page: index,
    limit: 100,
    total,
    total_pages: Math.ceil(total / 100),
  },
});

const fullPage = Array.from({ length: 100 }, (_, i) => row(400 + i));
const first = page(1, 101, fullPage);
const last = page(2, 101, [row(600)]);

function reader(...pages: unknown[]) {
  const readGatewayGovernance = vi.fn();
  for (const result of pages)
    readGatewayGovernance.mockResolvedValueOnce(result);
  return { readGatewayGovernance };
}

describe('stake Impact vote pages', () => {
  it('decodes canonical action references and uses the numbered total to stop', async () => {
    const gateway = reader(first, last);
    const votes = await readStakeImpactVotes(gateway, 'stake_test1x');
    expect(votes).toHaveLength(101);
    expect(votes.at(-1)).toMatchObject({
      action: `${'a'.repeat(64)}#600`,
      drep_id: drepId,
      chain_id: 'ab'.repeat(28),
      vote: 'yes',
      slot: '30',
      index: 2,
      timestamp: '2026-01-01T00:00:00.000Z',
    });
    expect(gateway.readGatewayGovernance.mock.calls).toEqual([
      ['stake/stake_test1x/drep-votes', { page: 1, limit: 100 }],
      ['stake/stake_test1x/drep-votes', { page: 2, limit: 100 }],
    ]);
  });

  it('accepts a known address with no votes', async () => {
    const gateway = reader(page(1, 0, []));
    await expect(
      readStakeImpactVotes(gateway, 'stake_test1x'),
    ).resolves.toEqual([]);
    expect(gateway.readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it('starts over once when a block lands between pages', async () => {
    const moved = (answer: ReturnType<typeof page>) => ({
      ...answer,
      slot: 46,
    });
    const gateway = reader(first, moved(last), moved(first), moved(last));
    await expect(
      readStakeImpactVotes(gateway, 'stake_test1x'),
    ).resolves.toHaveLength(101);
    expect(gateway.readGatewayGovernance).toHaveBeenCalledTimes(4);
  });

  it('gives up when the tip moves again on the second read', async () => {
    const moved = (answer: ReturnType<typeof page>, slot: number) => ({
      ...answer,
      slot,
    });
    await expect(
      readStakeImpactVotes(
        reader(first, moved(last, 46), moved(first, 46), moved(last, 47)),
        'stake_test1x',
      ),
    ).rejects.toMatchObject({ code: 'inconsistent_page' });
  });

  it('refuses more pages than it will read before reading them', async () => {
    const gateway = reader(page(1, 20_001, fullPage));
    await expect(
      readStakeImpactVotes(gateway, 'stake_test1x'),
    ).rejects.toMatchObject({ code: 'inconsistent_page' });
    expect(gateway.readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['changed total', page(2, 100, [])],
    ['missing row', page(2, 101, [])],
    ['duplicate row', page(2, 101, [fullPage[0]])],
    ['wrong page', { ...last, pagination: { ...last.pagination, page: 1 } }],
    [
      'bad action ID',
      page(2, 101, [{ ...row(1), proposal_id: 'gov_action1xx' }]),
    ],
  ])('does not silently accept %s', async (_label, final) => {
    await expect(
      readStakeImpactVotes(reader(first, final), 'stake_test1x'),
    ).rejects.toMatchObject({ code: 'inconsistent_page' });
  });
});
