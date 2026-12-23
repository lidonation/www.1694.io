import { describe, expect, it } from 'vitest';
import {
  gatewayCachePolicy,
  governanceCachePolicy,
} from './blockfrost.service';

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
    expect(gatewayCachePolicy('/txs/abc')).toEqual({ ttl: 86400 });
    expect(gatewayCachePolicy('/txs/abc', true)).toEqual({ bypass: true });
  });
});

describe('governanceCachePolicy', () => {
  it.each(['tip', 'votes', 'votes/drep1x'])('keeps %s live', (route) => {
    expect(governanceCachePolicy(route)).toEqual({ bypass: true });
  });
  const action = `proposals/${'a'.repeat(64)}/0`;
  it.each(['tally', 'voters', 'turnout'])('keeps an action %s live', (leaf) => {
    expect(governanceCachePolicy(`${action}/${leaf}`)).toEqual({
      bypass: true,
    });
  });
  it('leaves other proposal reads on the gateway default', () => {
    expect(governanceCachePolicy(`${action}/sentiment`)).toBeUndefined();
    expect(governanceCachePolicy('proposals')).toBeUndefined();
  });
  it('keeps latest lookups live', () => {
    expect(
      governanceCachePolicy('note-keys/drep1x', { latest: 'true' }),
    ).toEqual({ bypass: true });
  });
  it('leaves other routes on the gateway default', () => {
    expect(governanceCachePolicy('committee', { epoch: 600 })).toBeUndefined();
    expect(governanceCachePolicy('surveys/activity')).toBeUndefined();
  });
});
