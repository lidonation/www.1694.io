import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { ProposalsService } from '../proposals/proposals.service';
import type { FundingCycle } from './funding-groups.schema';

const logger = new Logger('LinkedActionRead');

const gatewayFailure = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable ||
  (error instanceof HttpException && error.getStatus() >= 500);

/**
 * One linked action read from the gateway. An action the ledger does not have
 * is `not imported`; a gateway that cannot answer makes only this action
 * `unavailable`, logged; any other failure propagates.
 */
export async function readIndexedAction(
  actions: Pick<ProposalsService, 'getProposalById'>,
  id: string,
  reason: string,
) {
  try {
    return await actions.getProposalById(id);
  } catch (error) {
    if (error instanceof NotFoundException)
      return { availability: 'not imported' as const, id, reason };
    if (!gatewayFailure(error)) throw error;
    logger.warn(
      `Linked action ${id} unavailable (${gatewayFailureReason(error)})`,
    );
    return {
      availability: 'unavailable' as const,
      id,
      reason: 'The Cardano gateway could not read this action.',
    };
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
      'The configured mandate action was not found on chain.',
    );
    return 'availability' in action
      ? action
      : { availability: 'imported' as const, action };
  }
}
