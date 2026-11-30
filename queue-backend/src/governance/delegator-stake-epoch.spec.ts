import { describe, expect, it } from 'vitest';
import {
  Credential,
  DRep,
  Ed25519KeyHash,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { validateDelegatorStakeEpoch } from './delegator-stake-epoch';
const address = RewardAddress.new(
  0,
  Credential.from_keyhash(Ed25519KeyHash.from_hex('ab'.repeat(28))),
)
  .to_address()
  .to_bech32();
const snapshot = () => ({
  network: 'preview',
  drepId: 'drep_always_abstain',
  epoch: 10,
  boundaryTime: '2026-01-01T00:00:00.000Z',
  boundarySlot: '1000',
  blockHash: 'ab'.repeat(32),
  source: 'ledger-test',
  sourceRevision: 'revision-1',
  evidenceRef: 'receipt-1',
  stakeKind: 'drep_controlled_including_rewards',
  transitionsComplete: true,
  expectedMembers: 1,
  expectedTotalLovelace: '9007199254740993',
  members: [
    {
      stakeAddress: address,
      amountLovelace: '9007199254740993',
      continuous: true,
    },
  ],
});
describe('authoritative delegator boundary ingestion contract', () => {
  it('preserves exact amounts and produces order-independent immutable fingerprints', () => {
    const s = validateDelegatorStakeEpoch(snapshot(), 'preview');
    expect(s.members[0].amountLovelace).toBe('9007199254740993');
    expect(s.digest).toHaveLength(64);
    expect(validateDelegatorStakeEpoch(snapshot(), 'preview').digest).toBe(
      s.digest,
    );
    const changed = snapshot();
    changed.members[0].continuous = false;
    expect(validateDelegatorStakeEpoch(changed, 'preview').digest).not.toBe(
      s.digest,
    );
  });
  it.each([
    { network: 'mainnet' },
    { stakeKind: 'pool_active_stake' },
    { transitionsComplete: false },
    { expectedMembers: 2 },
    { expectedTotalLovelace: '1' },
    { epoch: -1 },
    { boundaryTime: 'yesterday' },
    { boundarySlot: '-1' },
    { blockHash: 'unknown' },
    { sourceRevision: '' },
    { evidenceRef: '' },
  ])('rejects incomplete, incompatible or unproved inputs %j', (patch) => {
    expect(() =>
      validateDelegatorStakeEpoch({ ...snapshot(), ...patch }, 'preview'),
    ).toThrow();
  });
  it('requires an explicit deployment network and rejects duplicate accounts, unsafe numbers and unknown continuity', () => {
    expect(() => validateDelegatorStakeEpoch(snapshot(), undefined)).toThrow();
    const s = snapshot();
    s.members.push(s.members[0]);
    s.expectedMembers = 2;
    expect(() => validateDelegatorStakeEpoch(s, 'preview')).toThrow();
    for (const value of [9007199254740992, '-1', '1e9', '45000000000000001']) {
      expect(() =>
        validateDelegatorStakeEpoch(
          {
            ...snapshot(),
            members: [{ ...snapshot().members[0], amountLovelace: value }],
          },
          'preview',
        ),
      ).toThrow();
    }
    expect(() =>
      validateDelegatorStakeEpoch(
        {
          ...snapshot(),
          members: [{ ...snapshot().members[0], continuous: undefined }],
        },
        'preview',
      ),
    ).toThrow();
  });
  it('allows explicit proved empty epochs but never infers them from absent accounts', () => {
    expect(
      validateDelegatorStakeEpoch(
        {
          ...snapshot(),
          members: [],
          expectedMembers: 0,
          expectedTotalLovelace: '0',
        },
        'preview',
      ).members,
    ).toEqual([]);
  });
  it('canonicalizes DRep aliases, account ordering and mainnet reward credentials', () => {
    const drep = DRep.new_key_hash(Ed25519KeyHash.from_hex('cd'.repeat(28)));
    try {
      const a = snapshot();
      a.drepId = drep.to_bech32(false);
      const b = snapshot();
      b.drepId = drep.to_bech32(true);
      expect(validateDelegatorStakeEpoch(a, 'preview').digest).toBe(
        validateDelegatorStakeEpoch(b, 'preview').digest,
      );
      const second = RewardAddress.new(
        0,
        Credential.from_keyhash(Ed25519KeyHash.from_hex('ef'.repeat(28))),
      )
        .to_address()
        .to_bech32();
      a.members.push({
        stakeAddress: second,
        amountLovelace: '1',
        continuous: false,
      });
      a.expectedMembers = 2;
      a.expectedTotalLovelace = '9007199254740994';
      const before = validateDelegatorStakeEpoch(a, 'preview').digest;
      a.members.reverse();
      expect(validateDelegatorStakeEpoch(a, 'preview').digest).toBe(before);
      const mainnetAddress = RewardAddress.new(
        1,
        Credential.from_keyhash(Ed25519KeyHash.from_hex('ab'.repeat(28))),
      )
        .to_address()
        .to_bech32();
      expect(
        validateDelegatorStakeEpoch(
          {
            ...b,
            network: 'mainnet',
            members: [{ ...b.members[0], stakeAddress: mainnetAddress }],
          },
          'mainnet',
        ).network,
      ).toBe('mainnet');
      expect(() =>
        validateDelegatorStakeEpoch({ ...b, network: 'mainnet' }, 'mainnet'),
      ).toThrow('Stake address network mismatch');
    } finally {
      drep.free();
    }
  });
});
