import { describe, expect, it, vi } from 'vitest';
import type { GatewayActions } from '../governance/gateway-actions';
import { DrepService } from './drep.service';

const TX = 'e'.repeat(64);
const untitled = {
  proposal_tx_hash: TX,
  gov_action_proposal_index: 0,
  proposal: { title: null, abstract: null },
};
const gateway = {
  byIds: vi.fn().mockResolvedValue(
    new Map([
      [
        `${TX}#0`,
        {
          tx_hash: TX,
          cert_index: 0,
          governance_type: 'info_action',
          anchor_url: 'ipfs://bafy',
          anchor_hash: 'f'.repeat(64),
          submitted_at: null,
          status: 'active',
        },
      ],
    ]),
  ),
  anchor: vi.fn().mockResolvedValue({
    state: 'match',
    document: { body: { title: 'From the anchor' } },
  }),
} as unknown as GatewayActions;

function service(repository: object) {
  return Object.assign(Object.create(DrepService.prototype), {
    drepRepository: repository,
    gatewayActions: gateway,
  }) as DrepService;
}

describe('DrepService vote titles', () => {
  it('fills missing titles on the votes page', async () => {
    const page = { data: [untitled], total_items: 1 };
    const result = await service({
      getDRepVotedGovActions: vi.fn().mockResolvedValue(page),
    }).getDRepVotedGovActions('drep1x', 1, 5);
    expect(result.data[0].proposal.title).toBe('From the anchor');
  });

  it('fills missing titles on the located page and passes a miss through', async () => {
    const locate = vi
      .fn()
      .mockResolvedValueOnce({ found: true, page: { data: [untitled] } })
      .mockResolvedValueOnce({ found: false, page: null });
    const drep = service({ locateDRepGovAction: locate });
    const found = (await drep.locateDRepGovAction('drep1x', 'gov1')) as {
      page: { data: (typeof untitled)[] };
    };
    expect(found.page.data[0].proposal.title).toBe('From the anchor');
    expect(await drep.locateDRepGovAction('drep1x', 'gov1')).toEqual({
      found: false,
      page: null,
    });
  });
});
