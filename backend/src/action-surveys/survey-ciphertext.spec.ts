import { expect, test } from 'vitest';
import ciphertexts from '../../../docs/specs/ui-ux/assets/26-survey-vectors/sealed_ciphertexts.json';
import { QUICKNET_CHAIN, validSurveyCiphertext } from './survey-ciphertext';

for (const [vector, hex] of Object.entries(ciphertexts)) {
  const [round, plain] = vector.split(':');
  test(`checks the pinned quicknet frame for round ${round}`, () => {
    const bytes = Buffer.from(hex, 'hex');
    const padding = plain.length / 2;
    expect(
      validSurveyCiphertext(bytes, QUICKNET_CHAIN, Number(round), padding),
    ).toBe(true);
    expect(
      validSurveyCiphertext(
        bytes.subarray(0, -1),
        QUICKNET_CHAIN,
        Number(round),
        padding,
      ),
    ).toBe(false);
    expect(
      validSurveyCiphertext(bytes, QUICKNET_CHAIN, Number(round) + 1, padding),
    ).toBe(false);
    expect(
      validSurveyCiphertext(bytes, QUICKNET_CHAIN, Number(round), padding + 64),
    ).toBe(false);
    expect(
      validSurveyCiphertext(bytes, '00'.repeat(32), Number(round), padding),
    ).toBe(false);
    const macEnd = bytes.indexOf('\n', bytes.indexOf('--- '));
    const nonCanonical = Buffer.from(bytes);
    nonCanonical[macEnd - 1] = 'B'.charCodeAt(0);
    expect(
      validSurveyCiphertext(
        nonCanonical,
        QUICKNET_CHAIN,
        Number(round),
        padding,
      ),
    ).toBe(false);
    const changed = Buffer.from(bytes);
    changed[0] = 0xff;
    expect(
      validSurveyCiphertext(changed, QUICKNET_CHAIN, Number(round), padding),
    ).toBe(false);
  });
}
