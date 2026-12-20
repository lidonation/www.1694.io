import { describe, expect, it } from 'vitest';
import { gatewayCachePolicy } from './blockfrost.service';

describe('gatewayCachePolicy', () => {
  it.each([
    '/addresses/addr1x/utxos?page=2',
    '/accounts/stake1x',
    '/blocks/latest',
    '/epochs/latest',
    '/tx/submit',
  ])('keeps %s live', (endpoint) => {
    expect(gatewayCachePolicy(endpoint)).toEqual({ bypass: true });
  });
  it('keeps immutable records for a day', () => {
    expect(gatewayCachePolicy('/epochs/500/parameters')).toEqual({
      ttl: 86400,
    });
    expect(gatewayCachePolicy('/scripts/abc/json')).toEqual({ ttl: 86400 });
    expect(gatewayCachePolicy(`/blocks/${'a'.repeat(64)}`)).toEqual({
      ttl: 86400,
    });
  });
  it('uses the gateway default elsewhere and honours live', () => {
    expect(gatewayCachePolicy('/governance/dreps/drep1x')).toBeUndefined();
    expect(gatewayCachePolicy('/pools/pool1x', true)).toEqual({ bypass: true });
  });
});
