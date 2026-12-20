import { describe, expect, it, vi } from 'vitest';
import type { GatewayActions } from '../governance/gateway-actions';
import { titleVotesPage } from './drep-votes-titles';

const TX = 'c'.repeat(64);
const vote = (index: number, title: string | null) => ({
  proposal_tx_hash: TX,
  gov_action_proposal_index: index,
  proposal: { title, abstract: null },
});

describe('DRep votes titles', () => {
  it('fills missing vote titles from the action anchor like the actions list', async () => {
    const gateway = {
      byIds: vi.fn().mockResolvedValue(
        new Map([
          [
            `${TX}#1`,
            {
              tx_hash: TX,
              cert_index: 1,
              governance_type: 'treasury_withdrawals',
              anchor_url: 'ipfs://bafy',
              anchor_hash: 'd'.repeat(64),
              submitted_at: null,
              status: 'active',
            },
          ],
        ]),
      ),
      anchor: vi.fn().mockResolvedValue({
        state: 'match',
        document: { body: { title: 'Amaru treasury withdrawal' } },
      }),
    } as unknown as GatewayActions;
    const page = { data: [vote(0, 'Known'), vote(1, null)], total_items: 2 };
    const result = await titleVotesPage(gateway, page);
    expect(result.data.map((v) => v.proposal.title)).toEqual([
      'Known',
      'Amaru treasury withdrawal',
    ]);
    expect(result.total_items).toBe(2);
  });
});
