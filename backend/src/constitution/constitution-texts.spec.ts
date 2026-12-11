import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blake2bHex } from 'blakejs';
import { describe, expect, it } from 'vitest';
import { interimConstitution } from './constitution-history';
import { constitutionAnchors } from './constitution-texts.service';

const fixture = (id: string) =>
  readFileSync(join(__dirname, 'fixtures', `constitution-${id}.md`));
const description = (url: string, hash: string) => ({
  tag: 'NewConstitution',
  contents: [null, { anchor: { url, dataHash: hash } }],
});

// Spec 13 section 12.1: the anchor hash recorded on chain for each mainnet version.
describe.each([
  ['2.4', 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52'],
  ['2.3', '9fc568bb8ae398ff2e9b1cf7ca459c3648f865338a70248dd753aea175b0d4d4'],
  ['2.0', '170379f4c41a1833743837770e5bdb034c089a8edc835174e73a9c5b692676cc'],
  ['1.0', '2a61e2f4b63442978140c77a70daab3961b22b12b63b13949a390c097214d1c5'],
  ['interim', interimConstitution.anchor.hash],
])('the kept bytes of %s', (id, hash) => {
  it('hash to its anchor hash, and one changed byte does not', () => {
    const bytes = fixture(id);
    expect(blake2bHex(bytes, undefined, 32)).toBe(hash);
    const tampered = Buffer.from(bytes);
    tampered[tampered.length - 1] ^= 1;
    expect(blake2bHex(tampered, undefined, 32)).not.toBe(hash);
  });
});

describe('constitutionAnchors', () => {
  it('lists the Interim first, then each new anchor once, skipping what cannot be fetched', () => {
    const v24 = description(
      'ipfs://bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e',
      'B368BDAD83C727BBFE86425575233FB914EB76D05D89497F7790CF007FD95F52',
    );
    expect(
      constitutionAnchors([
        v24,
        v24,
        description(
          interimConstitution.anchor.url,
          interimConstitution.anchor.hash,
        ),
        description(`https://example.org/${'a'.repeat(120)}`, 'c'.repeat(64)),
        { tag: 'InfoAction' },
        null,
      ]),
    ).toEqual([
      interimConstitution.anchor,
      {
        url: 'ipfs://bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e',
        hash: 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
      },
    ]);
  });
});
