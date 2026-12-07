import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CycleMandateService } from './cycle-mandate.service';
import { CycleProposalsService } from '../actions-proposals/cycle-proposals.service';
import { FundingGroupsController } from './funding-groups.controller';
import catalogue from './data/catalogue.json';
import lists from './data/proposal-lists-2026-11-19.json';

describe('one mandate reader on list, cycle and proposal records (#372)', () => {
  it('distinguishes no mandate, a mandate not on chain, an unreachable gateway and a failed read', async () => {
    const actions = { getProposalById: vi.fn() };
    const service = new CycleMandateService(actions as never);
    expect(await service.read({ mandateActionId: null })).toBeNull();
    expect(actions.getProposalById).not.toHaveBeenCalled();
    actions.getProposalById.mockRejectedValue(new NotFoundException());
    expect(await service.read({ mandateActionId: 'ref' })).toMatchObject({
      availability: 'not imported',
      id: 'ref',
    });
    actions.getProposalById.mockRejectedValue(
      new ServiceUnavailableException('gateway down'),
    );
    expect(await service.read({ mandateActionId: 'ref' })).toMatchObject({
      availability: 'unavailable',
      id: 'ref',
    });
    actions.getProposalById.mockRejectedValue(new Error('programming error'));
    await expect(service.read({ mandateActionId: 'ref' })).rejects.toThrow(
      'programming error',
    );
  });
  it('list and cycle expose the identical canonical Info tally with stake pools, not a local recomputation', async () => {
    const action = {
      id: 'gov_action1mandate',
      governanceType: 'info_action',
      tallies: [{ body: 'spo', yes: 12, no: 3, threshold: null }],
      meaning: 'An info action is not enacted. The vote is a signal.',
    };
    const actions = { getProposalById: vi.fn().mockResolvedValue(action) };
    const mandate = new CycleMandateService(actions as never);
    const group = catalogue.groups[0];
    const cycle = {
      ...catalogue.cycles[0],
      proposalList: lists[0].proposalList,
    };
    const groups = {
      findAll: vi
        .fn()
        .mockResolvedValue([
          { ...group, cycles: [cycle], defaultCycle: cycle.slug },
        ]),
      findCycle: vi.fn().mockResolvedValue({ group, cycle }),
    };
    const list = await new CycleProposalsService(
      groups as never,
      mandate,
    ).findAll({});
    const full = await new FundingGroupsController(
      groups as never,
      mandate,
    ).findCycle(group.slug, cycle.slug);
    expect(list.mandateAction).toEqual({ availability: 'imported', action });
    expect(full).toHaveProperty('mandateAction', list.mandateAction);
  });
});
