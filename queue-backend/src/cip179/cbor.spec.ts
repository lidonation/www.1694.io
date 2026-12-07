import { describe, expect, it } from 'vitest';
import { Cbor, CborError, CborMap, decodeCbor, metadatumJson } from './cbor';
import { Encodable, encodeCbor, fromHex } from './cip179.fixtures';

/** Seeded so a failing case can be replayed. */
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomValue(next: () => number, depth = 0): Encodable {
  const pick = Math.floor(next() * (depth > 3 ? 4 : 6));
  switch (pick) {
    case 0:
      return (
        BigInt(Math.floor((next() - 0.5) * 2 ** 53)) *
        (next() < 0.2 ? 2n ** 10n : 1n)
      );
    case 1:
      return Uint8Array.from({ length: Math.floor(next() * 70) }, () =>
        Math.floor(next() * 256),
      );
    case 2:
      return 'é✓'.repeat(Math.floor(next() * 5)) + String(next());
    case 3:
      return Math.floor(next() * 1000);
    case 4:
      return Array.from({ length: Math.floor(next() * 4) }, () =>
        randomValue(next, depth + 1),
      );
    default:
      return new Map(
        Array.from({ length: Math.floor(next() * 4) }, (_, i) => [
          i,
          randomValue(next, depth + 1),
        ]),
      );
  }
}

function plain(v: Cbor): unknown {
  if (v instanceof CborMap)
    return v.entries.map(([k, x]) => [plain(k), plain(x)]);
  if (Array.isArray(v)) return v.map(plain);
  if (v instanceof Uint8Array) return { bytes: Buffer.from(v).toString('hex') };
  return v;
}
function plainEncodable(v: Encodable): unknown {
  if (v instanceof Map)
    return [...v.entries()].map(([k, x]) => [BigInt(k), plainEncodable(x)]);
  if (Array.isArray(v)) return v.map(plainEncodable);
  if (v instanceof Uint8Array) return { bytes: Buffer.from(v).toString('hex') };
  if (typeof v === 'number') return BigInt(v);
  return v;
}

describe('CBOR metadata reader', () => {
  it('keeps byte strings as bytes and integers beyond 2^53 exact', () => {
    const value = decodeCbor(
      fromHex(
        '83581c' + 'ab'.repeat(28) + '1bffffffffffffffff3bffffffffffffffff',
      ),
    );
    expect(value).toEqual([
      Uint8Array.from(Buffer.from('ab'.repeat(28), 'hex')),
      2n ** 64n - 1n,
      -(2n ** 64n),
    ]);
  });

  it('reads indefinite arrays, maps and chunked strings', () => {
    // [_ 1, {_ 0: "ab" (in two chunks)}, (_ h'01', h'02')]
    const value = decodeCbor(fromHex('9f01bf007f61616162ffff5f41014102ffff'));
    expect(plain(value)).toEqual([1n, [[0n, 'ab']], { bytes: '0102' }]);
  });

  it.each([
    ['tag', 'c11a514b67b0'],
    ['float', 'f93c00'],
    ['true', 'f5'],
    ['null', 'f6'],
    ['truncated', '5820ab'],
    ['trailing bytes', '0101'],
    ['bad UTF-8', '62c328'],
    ['reserved info', '1c'],
    ['indefinite integer', '1f'],
    ['foreign chunk', '5f6161ff'],
    ['huge count', '9b00000000ffffffff'],
  ])('rejects %s', (_name, hex) => {
    expect(() => decodeCbor(fromHex(hex))).toThrow(CborError);
  });

  it('rejects nesting deeper than 64 levels without overflowing the stack', () => {
    expect(() => decodeCbor(fromHex('81'.repeat(100_000) + '00'))).toThrow(
      CborError,
    );
  });

  it('round-trips seeded random metadata and never throws anything but CborError', () => {
    const next = prng(179);
    for (let i = 0; i < 500; i++) {
      const value = randomValue(next);
      const bytes = encodeCbor(value);
      expect(plain(decodeCbor(bytes))).toEqual(plainEncodable(value));
      const mutated = bytes.slice(0, Math.floor(next() * bytes.length));
      if (mutated.length)
        mutated[Math.floor(next() * mutated.length)] ^=
          1 + Math.floor(next() * 255);
      try {
        decodeCbor(mutated);
      } catch (e) {
        expect(e).toBeInstanceOf(CborError);
      }
    }
  });

  it('keeps a leading byte order mark in text', () => {
    expect(decodeCbor(encodeCbor('\uFEFFTitle'))).toBe('\uFEFFTitle');
  });

  it('stores a metadatum in the detailed JSON schema', () => {
    expect(
      metadatumJson(
        decodeCbor(
          encodeCbor(
            new Map<number, Encodable>([
              [1, [Uint8Array.of(1), 'x', 2n ** 60n]],
            ]),
          ),
        ),
      ),
    ).toEqual({
      map: [
        {
          k: { int: 1 },
          v: {
            list: [
              { bytes: '01' },
              { string: 'x' },
              { int: (2n ** 60n).toString() },
            ],
          },
        },
      ],
    });
  });
});
