import { describe, expect, it } from 'vitest';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { gatewayFailureReason } from './gateway-failure';

describe('gateway failure reasons', () => {
  it('keeps the route, which can carry a stake address, out of the reason', () => {
    const reason = gatewayFailureReason(
      new GatewayGovernanceUnavailable(
        'stake/stake_test1x/drep-votes',
        200,
        'inconsistent_page',
      ),
    );
    expect(reason).toBe('status 200: inconsistent_page');
  });

  it('reports a gateway read that got no response', () => {
    expect(
      gatewayFailureReason(
        new GatewayGovernanceUnavailable(
          'stake/stake_test1x/delegations',
          null,
        ),
      ),
    ).toBe('no response');
  });
});
