import { Injectable, NotFoundException } from '@nestjs/common';
import { ProposalsService } from '../proposals/proposals.service';
import type { FundingCycle } from './funding-groups.schema';

/** One indexed action read: an unindexed action is `not imported`, any other failure propagates. */
export async function readIndexedAction(
  actions: Pick<ProposalsService, 'getProposalById'>,
  id: string,
  reason: string,
) {
  try {
    return await actions.getProposalById(id);
  } catch (error) {
    if (!(error instanceof NotFoundException)) throw error;
    return { availability: 'not imported' as const, id, reason };
  }
}

@Injectable()
export class CycleMandateService {
  constructor(private readonly actions: ProposalsService) {}

  async read(cycle: Pick<FundingCycle, 'mandateActionId'> | null) {
    if (!cycle?.mandateActionId) return null;
    const action = await readIndexedAction(
      this.actions,
      cycle.mandateActionId,
      'The configured mandate action has not been indexed.',
    );
    return 'availability' in action
      ? action
      : { availability: 'imported' as const, action };
  }
}
