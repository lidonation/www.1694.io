import { afterEach, describe, expect, it, vi } from 'vitest';
import { snapshotReadNetwork } from './snapshot-network';

afterEach(() => vi.unstubAllEnvs());
describe('snapshot read network gate', () => {
  it.each([
    ['preview', '', 'preview'],
    ['mainnet', '', undefined],
    ['mainnet', 'closing_epoch', 'mainnet'],
    ['preprod', 'closing_epoch', undefined],
    ['', 'closing_epoch', undefined],
  ])(
    'network %s with semantics %s reads %s',
    (network, semantics, expected) => {
      vi.stubEnv('X_NETWORK', network);
      vi.stubEnv('X_SEMANTICS', semantics);
      expect(snapshotReadNetwork('X_NETWORK', 'X_SEMANTICS')).toBe(expected);
    },
  );
});
