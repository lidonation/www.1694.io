import { vi } from 'vitest';
import { resetProfileMetricsCache } from '../../src/governance/profile-metrics';

/**
 * A Cardano gateway double at `epoch`: the governance tip (the only chain-epoch
 * source) reports the configured network, and `/blocks/latest` agrees.
 */
export function gatewayAtEpoch(epoch: number) {
  return {
    getLatestBlock: vi.fn().mockResolvedValue({ epoch }),
    readGatewayGovernance: vi.fn((route: string) =>
      route === 'tip'
        ? Promise.resolve({
            epoch,
            data: { network: process.env.CARDANO_NETWORK },
          })
        : Promise.reject(new Error(`Unexpected gateway route ${route}`)),
    ),
  };
}

/** The tip must match CARDANO_NETWORK, and its shared cache must not leak between tests. */
export function useGatewayNetwork(network: 'preview' | 'mainnet' = 'preview') {
  vi.stubEnv('CARDANO_NETWORK', network);
  resetProfileMetricsCache();
}
