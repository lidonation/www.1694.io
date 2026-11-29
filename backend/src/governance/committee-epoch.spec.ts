import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
afterEach(() => vi.unstubAllEnvs());
describe('committee epoch read boundary', () => {
  it('keeps independently built API/queue contracts and entities identical', () => {
    for (const [api, queue] of [
      [
        '../common/committee-epoch.types.ts',
        '../../../queue-backend/src/governance/committee-epoch.types.ts',
      ],
      [
        '../entities/governance/committee-epoch-state.entity.ts',
        '../../../queue-backend/src/entities/governance/committee-epoch-state.entity.ts',
      ],
      [
        '../entities/governance/committee-epoch-member.entity.ts',
        '../../../queue-backend/src/entities/governance/committee-epoch-member.entity.ts',
      ],
    ])
      expect(
        readFileSync(resolve(process.cwd(), 'src/governance', api), 'utf8'),
      ).toBe(
        readFileSync(resolve(process.cwd(), 'src/governance', queue), 'utf8'),
      );
  });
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
