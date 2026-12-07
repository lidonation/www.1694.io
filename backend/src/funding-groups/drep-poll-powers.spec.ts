import { describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import {
  readDrepPollPowers,
  type GatewayGovernanceRead,
} from './drep-poll-powers';

const asRead = (read: unknown) => read as GatewayGovernanceRead;

const envelope = <T>(data: T, next_cursor: string | null = null) => ({
  source: 'dbsync' as const,
  epoch: 601,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-07T00:00:00Z',
  data,
  next_cursor,
});

const row = (drep_id: string, amount: string) => ({
  drep_id,
  has_script: false,
  amount,
  active_until: 700,
  active: true,
});

describe('readDrepPollPowers', () => {
  it('reads every page of the newest completed epoch distribution, as ada, sorted, without predefined options', async () => {
    const read = vi.fn((route: string, query: Record<string, unknown> = {}) => {
      if (route === 'tip') return Promise.resolve(envelope({}));
      expect(route).toBe('drep-distribution/600/dreps');
      return Promise.resolve(
        query.after === 'c1'
          ? envelope([row('drep1b', '50000000')])
          : envelope(
              [
                row('drep1c', '999000001'),
                row('drep_always_abstain', '900'),
                row('drep_always_no_confidence', '1100'),
                row('drep1a', '100000000'),
              ],
              'c1',
            ),
      );
    });
    await expect(readDrepPollPowers(asRead(read))).resolves.toEqual({
      epoch: 600,
      source: 'gateway drep-distribution',
      powers: [
        { drepId: 'drep1a', powerAda: '100.000000' },
        { drepId: 'drep1b', powerAda: '50.000000' },
        { drepId: 'drep1c', powerAda: '999.000001' },
      ],
    });
    expect(read).toHaveBeenCalledWith('drep-distribution/600/dreps', {
      limit: 100,
    });
    expect(read).toHaveBeenCalledWith('drep-distribution/600/dreps', {
      limit: 100,
      after: 'c1',
    });
  });

  it('fails on any page the gateway cannot answer, never returning partial powers', async () => {
    const read = vi.fn((route: string, query: Record<string, unknown> = {}) => {
      if (route === 'tip') return Promise.resolve(envelope({}));
      if (query.after)
        return Promise.reject(new GatewayGovernanceUnavailable(route, 503));
      return Promise.resolve(envelope([row('drep1a', '1')], 'c1'));
    });
    await expect(readDrepPollPowers(asRead(read))).rejects.toBeInstanceOf(
      GatewayGovernanceUnavailable,
    );
  });

  it('rejects a malformed amount instead of guessing a power', async () => {
    const read = (route: string) =>
      Promise.resolve(
        route === 'tip' ? envelope({}) : envelope([row('drep1a', '-5')]),
      );
    await expect(readDrepPollPowers(asRead(read))).rejects.toThrow('amount');
  });
});
