import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import { drepIdAliases } from './timeline-aliases';

const keyHash = Buffer.from('ab'.repeat(28), 'hex');
const cip105 = bech32.encode('drep', bech32.toWords(keyHash));
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), keyHash])),
);
const script129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x23]), keyHash])),
);
const script105 = bech32.encode('drep_script', bech32.toWords(keyHash));

describe('drepIdAliases', () => {
  it('derives both encodings of a key DRep from either form, with no database', () => {
    expect(new Set(drepIdAliases(cip105))).toEqual(new Set([cip105, cip129]));
    expect(new Set(drepIdAliases(cip129))).toEqual(new Set([cip105, cip129]));
  });

  it('derives both encodings of a script DRep', () => {
    expect(new Set(drepIdAliases(script129))).toEqual(
      new Set([script105, script129]),
    );
  });

  it('keeps an undecodable or automatic ID as is', () => {
    expect(drepIdAliases('drep_always_abstain')).toEqual([
      'drep_always_abstain',
    ]);
  });
});
