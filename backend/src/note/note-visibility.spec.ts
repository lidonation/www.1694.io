import { bech32 } from 'bech32';
import { delegatedDrepIds, noteReadId } from './note-visibility';

const encode = (prefix: string, bytes: Buffer) =>
  bech32.encode(prefix, bech32.toWords(bytes));
describe('Note reader identifiers', () => {
  it.each([false, true])(
    'matches legacy and CIP-129 IDs without mixing credential kinds (script=%s)',
    (script) => {
      const hash = Buffer.alloc(28, 7);
      const legacy = encode(script ? 'drep_script' : 'drep', hash);
      const current = encode(
        'drep',
        Buffer.concat([Buffer.from([script ? 0x23 : 0x22]), hash]),
      );
      const otherKind = encode(
        'drep',
        Buffer.concat([Buffer.from([script ? 0x22 : 0x23]), hash]),
      );
      expect(delegatedDrepIds(legacy)).toEqual([legacy, current]);
      expect(delegatedDrepIds(current)).toEqual([legacy, current]);
      expect(delegatedDrepIds(current)).not.toContain(otherKind);
    },
  );
  it.each([
    undefined,
    '',
    'always_abstain',
    'always_no_confidence',
    'malformed',
    encode('stake', Buffer.alloc(28)),
    encode('drep', Buffer.alloc(29)),
    encode('drep', Buffer.alloc(27)),
  ])('denies unusable DRep identity %s', (id) => {
    expect(delegatedDrepIds(id)).toEqual([]);
  });
  it('round trips deterministic credential hashes in both forms and rejects checksum changes', () => {
    for (let seed = 0; seed < 64; seed++) {
      const legacy = encode(
        seed % 2 ? 'drep_script' : 'drep',
        Buffer.alloc(28, seed),
      );
      const aliases = delegatedDrepIds(legacy);
      expect(delegatedDrepIds(aliases[1])).toEqual(aliases);
      const corrupt = legacy.slice(0, -1) + (legacy.endsWith('q') ? 'p' : 'q');
      expect(delegatedDrepIds(corrupt)).toEqual([]);
    }
  });
  it.each(['1', 1, '2147483647'])('accepts database note id %s', (id) => {
    expect(noteReadId(id)).toBe(Number(id));
  });
  it.each([
    '',
    '1.2',
    '-1',
    '0',
    'Infinity',
    'NaN',
    '2147483648',
    '1e2',
    '0x10',
    '1; SELECT 1',
  ])('rejects invalid note id %s', (id) => {
    expect(noteReadId(id)).toBeNull();
  });
});
