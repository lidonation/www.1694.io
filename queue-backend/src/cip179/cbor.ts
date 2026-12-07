/**
 * Strict CBOR reader for Cardano transaction metadata (RFC 8949 subset).
 *
 * db-sync's `tx_metadata.bytes` holds the CBOR of one label's metadatum. Only
 * the metadatum shapes are accepted: integers, byte strings, text, arrays and
 * maps, definite or indefinite. Tags, floats and simple values are rejected,
 * so byte strings (transaction ids, hashes, credentials) keep their bytes
 * instead of the lossy text form db-sync puts in `tx_metadata.json`.
 */
export type Cbor = bigint | Uint8Array | string | Cbor[] | CborMap;

export class CborMap {
  constructor(readonly entries: ReadonlyArray<readonly [Cbor, Cbor]>) {}

  /** The value under an integer key, or undefined. */
  get(key: number): Cbor | undefined {
    const wanted = BigInt(key);
    for (const [k, v] of this.entries) if (k === wanted) return v;
    return undefined;
  }

  /** Integer keys in encoded order; null when any key is not an integer. */
  intKeys(): bigint[] | null {
    const keys: bigint[] = [];
    for (const [k] of this.entries) {
      if (typeof k !== 'bigint') return null;
      keys.push(k);
    }
    return keys;
  }
}

export class CborError extends Error {}

const MAX_DEPTH = 64;
const BREAK = 0xff;
// ignoreBOM keeps a leading U+FEFF, so stored text matches the on-chain bytes.
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function decodeCbor(input: Uint8Array): Cbor {
  const reader = new Reader(input);
  const value = reader.item(0);
  if (reader.offset !== input.length)
    throw new CborError('trailing bytes after the first item');
  return value;
}

class Reader {
  offset = 0;
  constructor(private readonly bytes: Uint8Array) {}

  private byte(): number {
    if (this.offset >= this.bytes.length) throw new CborError('truncated');
    return this.bytes[this.offset++];
  }

  private take(length: bigint): Uint8Array {
    if (length > BigInt(this.bytes.length - this.offset))
      throw new CborError('truncated');
    const n = Number(length);
    const out = this.bytes.slice(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }

  /** The argument of a head byte; null marks an indefinite length. */
  private argument(info: number): bigint | null {
    if (info < 24) return BigInt(info);
    if (info === 31) return null;
    if (info > 27) throw new CborError('reserved additional info');
    let value = 0n;
    for (let i = 0; i < 2 ** (info - 24); i++)
      value = (value << 8n) | BigInt(this.byte());
    return value;
  }

  private count(length: bigint): number {
    // Every item takes at least one byte, so a larger count cannot be honest.
    if (length > BigInt(this.bytes.length - this.offset))
      throw new CborError('truncated');
    return Number(length);
  }

  private chunks(major: number): Uint8Array {
    const parts: Uint8Array[] = [];
    for (;;) {
      if (this.bytes[this.offset] === BREAK) {
        this.offset++;
        break;
      }
      const head = this.byte();
      if (head >> 5 !== major)
        throw new CborError('indefinite string with a foreign chunk');
      const length = this.argument(head & 0x1f);
      if (length === null) throw new CborError('nested indefinite string');
      parts.push(this.take(length));
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  item(depth: number): Cbor {
    if (depth > MAX_DEPTH) throw new CborError('nested too deeply');
    const head = this.byte();
    const major = head >> 5;
    const info = head & 0x1f;
    if (major === 7 || major === 6)
      throw new CborError('tags, floats and simple values are not metadata');
    const arg = this.argument(info);
    if (arg === null && major < 2)
      throw new CborError('indefinite length integer');
    switch (major) {
      case 0:
        return arg;
      case 1:
        return -1n - arg;
      case 2:
        return arg === null ? this.chunks(2) : this.take(arg);
      case 3:
        try {
          return utf8.decode(arg === null ? this.chunks(3) : this.take(arg));
        } catch (e) {
          if (e instanceof CborError) throw e;
          throw new CborError('text is not valid UTF-8');
        }
      case 4: {
        const items: Cbor[] = [];
        if (arg === null) {
          while (this.bytes[this.offset] !== BREAK) {
            if (this.offset >= this.bytes.length)
              throw new CborError('truncated');
            items.push(this.item(depth + 1));
          }
          this.offset++;
        } else
          for (let i = this.count(arg); i > 0; i--)
            items.push(this.item(depth + 1));
        return items;
      }
      default: {
        const entries: [Cbor, Cbor][] = [];
        const next = () => {
          const key = this.item(depth + 1);
          entries.push([key, this.item(depth + 1)]);
        };
        if (arg === null) {
          while (this.bytes[this.offset] !== BREAK) {
            if (this.offset >= this.bytes.length)
              throw new CborError('truncated');
            next();
          }
          this.offset++;
        } else for (let i = this.count(arg); i > 0; i--) next();
        return new CborMap(entries);
      }
    }
  }
}

export const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

/** cardano-cli's detailed JSON schema, so a stored metadatum keeps every byte. */
export function metadatumJson(value: Cbor): unknown {
  if (typeof value === 'bigint')
    return {
      int: Number.isSafeInteger(Number(value))
        ? Number(value)
        : value.toString(),
    };
  if (typeof value === 'string') return { string: value };
  if (value instanceof Uint8Array) return { bytes: toHex(value) };
  if (Array.isArray(value)) return { list: value.map(metadatumJson) };
  return {
    map: value.entries.map(([k, v]) => ({
      k: metadatumJson(k),
      v: metadatumJson(v),
    })),
  };
}
