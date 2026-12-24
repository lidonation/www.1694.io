import type { GovernanceReader } from '../../../action-surveys/shared/gateway-governance';

/** The chain epoch from the gateway tip, checked against the configured network. */
export async function readChainEpoch(
  chain: GovernanceReader,
): Promise<number | null> {
  const network = process.env.CARDANO_NETWORK;
  if (network !== 'preview' && network !== 'mainnet')
    throw new Error('CARDANO_NETWORK must be preview or mainnet');
  const tip = await chain.readGatewayGovernance<{ network?: unknown }>('tip');
  if (tip.data.network !== network)
    throw new Error(
      `Governance tip network ${JSON.stringify(tip.data.network) ?? 'missing'} is not ${network}`,
    );
  const epoch: unknown = tip.epoch;
  return typeof epoch === 'number' && Number.isSafeInteger(epoch) && epoch >= 0
    ? epoch
    : null;
}
