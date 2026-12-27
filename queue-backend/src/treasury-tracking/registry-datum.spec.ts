import { describe, expect, it } from 'vitest';
import { readRegistryDatum } from './registry-datum';

const treasury = '5fbb3e5295c211c7595ddd23db2e0a0833131e0681cc7ea800f85d34';
const vendor = '184620d80ff5bd4617ba9e91950c14af8bbc237a0ed7b679695479cd';
const script = (hash: string) => `d87a9f581c${hash}ff`;
const datum = (...fields: string[]) => `d8799f${fields.join('')}ff`;

describe('registry datum (#867)', () => {
  it('reads both script hashes', () => {
    expect(readRegistryDatum(datum(script(treasury), script(vendor)))).toEqual({
      treasuryScriptHash: treasury,
      vendorScriptHash: vendor,
    });
  });

  it('reads an all-zero vendor hash as no vendor contract', () => {
    expect(
      readRegistryDatum(datum(script(treasury), script('0'.repeat(56)))),
    ).toEqual({ treasuryScriptHash: treasury, vendorScriptHash: null });
  });

  it.each([
    ['not CBOR', 'zz'],
    ['empty', ''],
    ['one field', datum(script(treasury))],
    ['a bare hash', datum(`581c${treasury}`, script(vendor))],
    ['a key credential', datum(script(treasury), `d8799f581c${vendor}ff`)],
    ['a deeply nested datum', '9f'.repeat(8_000) + 'ff'.repeat(8_000)],
    ['a short hash', datum('d87a9f42abcdff', script(vendor))],
  ])('refuses %s', (_, hex) => {
    expect(readRegistryDatum(hex)).toBeNull();
  });
});
