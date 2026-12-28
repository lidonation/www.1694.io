import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { committeeReadNetwork, committeeContext } from './committee-epoch';
import type { CommitteeEpochSnapshot } from '../common/committee-epoch.types';
const snapshot = (): CommitteeEpochSnapshot => ({
  network: 'preview',
  epochNo: 12,
  source: 'ledger-fixture',
  complete: true,
  expectedMemberCount: 4,
  confidence: 'normal',
  thresholdNumerator: 2,
  thresholdDenominator: 3,
  members: [
    {
      coldCredential: 'a',
      hotCredential: 'new',
      voterAliases: ['old', 'new'],
      expirationEpoch: 12,
      resigned: false,
    },
    {
      coldCredential: 'expired',
      hotCredential: 'expired-hot',
      voterAliases: ['expired-hot'],
      expirationEpoch: 11,
      resigned: false,
    },
    {
      coldCredential: 'resigned',
      hotCredential: 'resigned-hot',
      voterAliases: ['resigned-hot'],
      expirationEpoch: 20,
      resigned: true,
    },
    {
      coldCredential: 'unregistered',
      hotCredential: null,
      voterAliases: [],
      expirationEpoch: 20,
      resigned: false,
    },
  ],
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
describe('committee epoch read boundary', () => {
  it('keeps term-boundary members eligible, excluding expiry/resignation/unregistered', () => {
    expect(committeeContext(snapshot(), 'preview', 12)).toMatchObject({
      committeeThreshold: 2 / 3,
      committeeConfidence: 'normal',
      committeeMembers: [
        { voter: 'a', eligible: true, voterAliases: ['old', 'new'] },
        { voter: 'expired', eligible: false },
        { voter: 'resigned', eligible: false },
        { voter: 'unregistered', eligible: false },
      ],
    });
  });
  it('never substitutes a partial, wrong epoch or wrong network set', () => {
    for (const [s, network, epoch] of [
      [{ ...snapshot(), complete: false }, 'preview', 12],
      [snapshot(), 'mainnet', 12],
      [snapshot(), 'preview', 13],
      [{ ...snapshot(), expectedMemberCount: 9 }, 'preview', 12],
    ] as const)
      expect(committeeContext(s, network, epoch)).toEqual({
        committeeMembers: null,
        committeeThreshold: null,
        committeeConfidence: null,
      });
  });
  it('warns once that the settings are missing, not on every read', async () => {
    vi.resetModules();
    const fresh = await import('./committee-epoch.js');
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    fresh.committeeReadNetwork();
    expect(warn).not.toHaveBeenCalled();
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'mainnet');
    vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', '');
    fresh.committeeReadNetwork();
    fresh.committeeReadNetwork();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('COMMITTEE_EPOCH_SEMANTICS'),
    );
  });
  it('requires explicit network activation and mainnet sign-off', () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', '');
    expect(committeeReadNetwork()).toBeUndefined();
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    expect(committeeReadNetwork()).toBe('preview');
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'mainnet');
    vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', '');
    expect(committeeReadNetwork()).toBeUndefined();
    vi.stubEnv('COMMITTEE_EPOCH_SEMANTICS', 'closing_epoch');
    expect(committeeReadNetwork()).toBe('mainnet');
  });
});
