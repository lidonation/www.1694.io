import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import { identityVectors } from './governance-read.fixtures';
import { drepCredentialKey } from './governance-identity';

describe('Adder DRep credential identifiers', () => {
  it('joins legacy certificates and tagged voters without aliasing key and script hashes', () => {
    for (const v of identityVectors())
      expect(drepCredentialKey(v.id, v.hash)).toBe(v.key);
  });
  it('refuses bad checksums, wrong hashes, unsupported headers and non-DRep IDs', () => {
    const v = identityVectors()[0];
    expect(
      drepCredentialKey(
        v.id.slice(0, -1) + (v.id.endsWith('q') ? 'p' : 'q'),
        v.hash,
      ),
    ).toBeNull();
    expect(drepCredentialKey(v.id, '00'.repeat(28))).toBeNull();
    expect(drepCredentialKey(v.id.toUpperCase(), v.hash)).toBeNull();
    for (const [prefix, bytes] of [
      ['pool', v.hash],
      ['drep', '12' + v.hash],
      ['drep', '00'],
      ['drep_script', '23' + v.hash],
    ])
      expect(
        drepCredentialKey(
          bech32.encode(prefix, bech32.toWords(Buffer.from(bytes, 'hex'))),
          v.hash,
        ),
      ).toBeNull();
  });
});
