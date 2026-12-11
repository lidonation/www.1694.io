import { describe, expect, test } from 'vitest';
import { bech32 } from 'bech32';
import {
  impactDrepKey,
  impactDreps,
  impactHref,
  impactPageNumber,
} from '@/lib/voterImpact';
import { impactPage } from './fixtures/impact';
describe('Impact URL and delegation identity', () => {
  test.each(['0', '-1', '1.5', 'NaN', 'Infinity', '9007199254740992', ''])(
    'invalid page %s cannot reach the API',
    (value) => {
      expect(impactPageNumber(new URLSearchParams({ page: value }))).toBe(1);
    },
  );
  test('page and filter changes preserve unrelated state, never duplicate parameters', () => {
    const params = new URLSearchParams('page=3&drep=drep1a&theme=dark');
    expect(impactHref('/impact', params, { page: 1 })).toBe(
      '/impact?drep=drep1a&theme=dark',
    );
    expect(impactHref('/impact', params, { drep: 'drep1b' })).toBe(
      '/impact?drep=drep1b&theme=dark',
    );
    expect(params.get('page')).toBe('3');
  });
  test('CIP-105/129 aliases merge without losing current or unconfirmed periods', () => {
    const hash = Array(28).fill(7),
      legacy = bech32.encode('drep', bech32.toWords(hash));
    const modern = bech32.encode('drep', bech32.toWords([0x22, ...hash]));
    expect(impactDrepKey(legacy)).toBe(impactDrepKey(modern));
    const script = bech32.encode('drep', bech32.toWords([0x23, ...hash]));
    const legacyScript = bech32.encode('drep_script', bech32.toWords(hash));
    expect(impactDrepKey(script)).toBe(impactDrepKey(legacyScript));
    expect(impactDrepKey(script)).not.toBe(impactDrepKey(modern));
    const data = impactPage();
    data.summary.byDrep = [];
    data.periods[0].drep_id = legacy;
    data.periods[1].drep_id = modern;
    data.periods[1].usable = false;
    expect(impactDreps(data)).toEqual([
      { id: modern, name: 'Ada Lovelace', current: true, unconfirmed: true },
    ]);
    for (const text of ['constructor', 'drep_always_abstain', 'wrong1bad'])
      expect(impactDrepKey(text)).toBe(text);
  });
});
