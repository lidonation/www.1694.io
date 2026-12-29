import { Logger } from '@nestjs/common';
import { gatewayFailureReason } from './gateway-failure';
import type { GatewayActions } from './gateway-actions';

const logger = new Logger('WithdrawalTotal');

/** The lovelace a treasury withdrawal asks for; null for any other action, or when it cannot be read. */
export async function withdrawalTotal(
  gateway: Pick<GatewayActions, 'withdrawals'>,
  action: Parameters<GatewayActions['withdrawals']>[0],
): Promise<string | null> {
  if (action.governance_type !== 'treasury_withdrawals') return null;
  try {
    const rows = await gateway.withdrawals(action);
    return rows
      .reduce((sum, { amountLovelace }) => sum + BigInt(amountLovelace), 0n)
      .toString();
  } catch (error) {
    logger.warn(
      `Withdrawal total unavailable (${gatewayFailureReason(error)})`,
    );
    return null;
  }
}
