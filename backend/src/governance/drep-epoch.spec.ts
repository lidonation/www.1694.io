import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import { readFileSync } from 'node:fs';
import { validateDRepEpoch, type DRepEpochSnapshot } from './drep-epoch';
const credential = Buffer.alloc(28, 1);
const legacy = bech32.encode('drep', bech32.toWords(credential));
const modern = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), credential])),
);
const snapshot = (): DRepEpochSnapshot => ({
  network: 'preview',
  epoch: 12,
  complete: true,
  source: 'trusted-fixture',
  expectedMembers: 3,
  expectedTotalLovelace: '12345678901234570',
  members: [
    { voter: legacy, amountLovelace: '12345678901234567', active: false },
    { voter: 'drep_always_abstain', amountLovelace: '1', active: true },
    { voter: 'drep_always_no_confidence', amountLovelace: '2', active: true },
  ],
});
describe('complete DRep epoch contract', () => {
  it('normalizes old/new IDs and preserves bigint, inactivity and zero-power registered rows', () => {
    const a = validateDRepEpoch(snapshot(), 'preview');
    expect(a.members[0]).toEqual({
      voter: modern,
      amountLovelace: '12345678901234567',
      active: false,
    });
    const zero = snapshot();
    zero.members[0].amountLovelace = '0';
    zero.expectedTotalLovelace = '3';
    expect(validateDRepEpoch(zero, 'preview').members).toHaveLength(3);
  });
  it.each([
    (s: DRepEpochSnapshot) => {
      s.expectedMembers++;
    },
    (s: DRepEpochSnapshot) => {
      s.expectedTotalLovelace = '1';
    },
    (s: DRepEpochSnapshot) => {
      s.members.pop();
      s.expectedMembers--;
      s.expectedTotalLovelace = '12345678901234568';
    },
    (s: DRepEpochSnapshot) => {
      s.members[0].voter = 'not-a-drep';
    },
    (s: DRepEpochSnapshot) => {
      s.members[0].amountLovelace = '45000000000000001';
    },
    (s: DRepEpochSnapshot) => {
      Reflect.set(s.members[0], 'active', null);
    },
    (s: DRepEpochSnapshot) => {
      s.members[1].active = false;
    },
    (s: DRepEpochSnapshot) => {
      s.members.push({ ...s.members[0], voter: modern });
      s.expectedMembers++;
    },
    (s: DRepEpochSnapshot) => {
      Reflect.set(s, 'complete', false);
    },
    (s: DRepEpochSnapshot) => {
      s.epoch = -1;
    },
  ])('rejects incomplete, corrupt or duplicate evidence %#', (mutate) => {
    const s = snapshot();
    mutate(s);
    expect(() => validateDRepEpoch(s, 'preview')).toThrow();
  });
  it.each([
    'not-a-drep',
    'cc_hot1qgqsyqcyq5rqwzqfpg9scrgwpugpzysnzs23v9ccrydpk8qarc0jqqqqqqqqqqqqqqqqqqqqqqqqq',
  ])(
    'reports an unparseable DRep ID %s as a stable Error, not a raw library string',
    (voter) => {
      const s = snapshot();
      s.members[0].voter = voter;
      expect(() => validateDRepEpoch(s, 'preview')).toThrow(
        new Error('Invalid DRep epoch member'),
      );
    },
  );
  it('requires an explicit matching network', () => {
    for (const network of [undefined, 'mainnet', 'preprod'])
      expect(() => validateDRepEpoch(snapshot(), network)).toThrow();
  });
  it('keeps writer and reader contracts identical', () => {
    expect(readFileSync(`${__dirname}/drep-epoch.ts`, 'utf8')).toBe(
      readFileSync(
        `${__dirname}/../../../queue-backend/src/governance/drep-epoch.ts`,
        'utf8',
      ),
    );
  });
});
