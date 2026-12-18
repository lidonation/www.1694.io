import { bech32 } from 'bech32';
import { describe, expect, it } from 'vitest';
import {
  buildDrepHandleMappings,
  canonicalDrepId,
} from './drep-handle-mappings';

const hash = new Array<number>(28).fill(17);
const id = (prefix: string, bytes: number[]) =>
  bech32.encode(prefix, bech32.toWords(bytes));
const key = id('drep', [0x22, ...hash]);
const script = id('drep', [0x23, ...hash]);
const legacy = id('drep', hash);
const legacyScript = id('drep_script', hash);
const row = (name: string, slot: number, drep: unknown) => ({
  name,
  updated_slot_number: slot,
  drep,
});

describe('DRep Handle mappings', () => {
  it('normalizes CIP-105 IDs without mixing key and script credentials', () => {
    expect(canonicalDrepId(legacy)).toBe(key);
    expect(canonicalDrepId(id('drep_vkh', hash))).toBe(key);
    expect(canonicalDrepId(legacyScript)).toBe(script);
    expect(canonicalDrepId(key)).toBe(key);
    expect(canonicalDrepId(script)).toBe(script);
    expect(canonicalDrepId(id('stake_vkh', hash))).toBeUndefined();
    expect(canonicalDrepId(id('drep', [0x02, ...hash]))).toBeUndefined();
  });

  it('selects the most recent valid @drep mapping regardless of feed order', () => {
    const rows = [
      row('new@drep', 20, {
        cip_129: key,
        cip_105: legacy,
        hex: '11'.repeat(28),
      }),
      row('conflict@drep', 90, { cip_129: key, hex: '22'.repeat(28) }),
      row('old@drep', 10, { cip_105: legacy }),
      row('mismatch@drep', 30, { cip_129: key, cip_105: legacyScript }),
      row('not-a-drep@other', 40, { cip_129: key }),
      row('stake@drep', 50, { cip_105: id('stake_vkh', hash) }),
      row('script@drep', 3, { cip_129: script, cip_105: legacyScript }),
      row('wrong-encoding@drep', 60, { cip_129: legacy }),
      row('bad-slot@drep', -1, { cip_129: key }),
    ];
    const expected = { [key]: 'new@drep', [script]: 'script@drep' };
    expect(buildDrepHandleMappings(rows)).toEqual(expected);
    expect(buildDrepHandleMappings(rows.reverse())).toEqual(expected);
  });
});
