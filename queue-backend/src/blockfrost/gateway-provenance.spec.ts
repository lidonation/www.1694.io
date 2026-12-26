import { describe, expect, it } from 'vitest';
import { hasGatewayProvenance } from '../action-surveys/shared/gateway-provenance';

const tip = {
  source: 'dbsync',
  network: 'preview',
  history: 'verified',
  freshness: 'current',
  epoch: 1200,
  slot: 2400,
  block_height: null,
  updated_at: '2026-02-06T00:00:20Z',
  data: [],
};

describe('hasGatewayProvenance', () => {
  it.each([false, true])(
    'accepts a stale db-sync tip (native: %s): the gateway labels it, the app decides',
    (native) => {
      expect(
        hasGatewayProvenance({ ...tip, freshness: 'stale' }, 'preview', native),
      ).toBe(true);
    },
  );

  it.each([
    { freshness: 'unknown' },
    { freshness: undefined },
    { network: 'mainnet' },
    { history: 'unknown' },
  ])('rejects a native answer with %j', (override) => {
    expect(hasGatewayProvenance({ ...tip, ...override }, 'preview', true)).toBe(
      false,
    );
  });
});
