import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { DrepService } from './drep.service';

describe('DRep detail Blockfrost fallback', () => {
  it('does not report voting power as live stake', async () => {
    const service = Object.assign(Object.create(DrepService.prototype), {
      drepRepository: {
        getSingleDrepViaVoterID: vi
          .fn()
          .mockRejectedValue(new NotFoundException()),
      },
      blockfrostService: {
        getDRepInfo: vi.fn().mockResolvedValue({
          drep_id: 'drep1new',
          hex: 'ab'.repeat(28),
          amount: '5000000',
          active: true,
          retired: false,
          has_script: false,
          active_epoch: 500,
        }),
        getDRepMetadata: vi.fn().mockRejectedValue(new Error('none')),
      },
    }) as DrepService;

    const drep = (await service.getSingleDrepViaVoterID('drep1new')) as {
      voting_power: string;
      live_stake: string | null;
    };

    expect(drep.voting_power).toBe('5');
    expect(drep.live_stake).toBeNull();
  });
});

describe('DRep detail fallback delegator totals', () => {
  const service = (getDRepDelegators: ReturnType<typeof vi.fn>) =>
    Object.assign(Object.create(DrepService.prototype), {
      drepRepository: {
        getSingleDrepViaVoterID: vi
          .fn()
          .mockRejectedValue(new NotFoundException()),
      },
      blockfrostService: {
        getDRepInfo: vi.fn().mockResolvedValue({
          drep_id: 'drep1new',
          hex: 'ab'.repeat(28),
          amount: '5000000',
          active: true,
          retired: false,
          has_script: false,
          active_epoch: 500,
        }),
        getDRepDelegators,
      },
    }) as DrepService;

  it('reports live stake and delegators from a complete chain list', async () => {
    const drep = (await service(
      vi.fn().mockResolvedValue([
        { address: 'stake_test1a', amount: '2500000' },
        { address: 'stake_test1b', amount: '1000001' },
      ]),
    ).getSingleDrepViaVoterID('drep1new')) as {
      live_stake: string | null;
      delegation_vote_count: number | null;
      voting_power: string;
    };
    expect(drep.delegation_vote_count).toBe(2);
    expect(drep.live_stake).toBe('3.500001');
    expect(drep.voting_power).toBe('5');
  });

  it('keeps both unknown when the delegator list cannot be read', async () => {
    const drep = (await service(
      vi.fn().mockRejectedValue(new Error('offline')),
    ).getSingleDrepViaVoterID('drep1new')) as {
      live_stake: string | null;
      delegation_vote_count: number | null;
    };
    expect(drep.delegation_vote_count).toBeNull();
    expect(drep.live_stake).toBeNull();
  });

  it('keeps both unknown when the list is longer than it reads', async () => {
    const full = Array.from({ length: 100 }, () => ({ amount: '1' }));
    const drep = (await service(
      vi.fn().mockResolvedValue(full),
    ).getSingleDrepViaVoterID('drep1new')) as {
      live_stake: string | null;
      delegation_vote_count: number | null;
    };
    expect(drep.delegation_vote_count).toBeNull();
    expect(drep.live_stake).toBeNull();
  });
});
