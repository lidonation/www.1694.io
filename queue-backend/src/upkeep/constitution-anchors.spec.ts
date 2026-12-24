import { describe, expect, it } from 'vitest';
import { constitutionAnchors } from './constitution-texts';
import { interimConstitution } from './shared/constitution/constitution-anchors';

const description = (url: string, hash: string) => ({
  tag: 'NewConstitution',
  contents: [null, { anchor: { url, dataHash: hash } }],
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
