export type Cip179Integer = number | bigint;

export type Cip179Metadatum =
  | Cip179Integer
  | string
  | Uint8Array
  | readonly Cip179Metadatum[]
  | ReadonlyMap<Cip179Metadatum, Cip179Metadatum>;

export type Cip179Answer = { question: number } & (
  | { type: 0; value: Cip179Metadatum }
  | { type: 1; option: number }
  | { type: 2 | 3; options: readonly number[] }
  | { type: 4; value: Cip179Integer }
  | { type: 5 | 6; pairs: readonly (readonly [number, Cip179Integer])[] }
);

export function isCip179List(
  value: Cip179Metadatum,
): value is readonly Cip179Metadatum[] {
  return Array.isArray(value);
}

export function isCip179Map(
  value: Cip179Metadatum,
): value is ReadonlyMap<Cip179Metadatum, Cip179Metadatum> {
  return value instanceof Map;
}

export const CIP179_CHUNK_BYTES = 64;
const utf8 = new TextEncoder();
const maxArgument = BigInt('18446744073709551615');

export function assertMetadataInteger(value: Cip179Integer) {
  if (
    (typeof value === 'number' && !Number.isSafeInteger(value)) ||
    value < -maxArgument - BigInt(1) ||
    value > maxArgument
  ) {
    throw new RangeError('CIP-179 metadata requires an exact CBOR integer');
  }
}

export function assertBoundedText(value: string) {
  if (utf8.encode(value).length > CIP179_CHUNK_BYTES)
    throw new RangeError('CIP-179 metadata text exceeds 64 UTF-8 bytes');
}

function assertAnswerMetadatum(value: Cip179Metadatum): void {
  if (typeof value === 'number' || typeof value === 'bigint') {
    assertMetadataInteger(value);
  } else if (typeof value === 'string') {
    assertBoundedText(value);
  } else if (value instanceof Uint8Array) {
    if (value.length > CIP179_CHUNK_BYTES)
      throw new RangeError('CIP-179 metadata bytes exceed 64 bytes');
  } else if (isCip179Map(value)) {
    for (const [key, item] of value) {
      assertAnswerMetadatum(key);
      assertAnswerMetadatum(item);
    }
  } else if (isCip179List(value)) {
    for (const item of value) assertAnswerMetadatum(item);
  } else {
    throw new TypeError('Invalid CIP-179 answer metadatum');
  }
}

/** The same tagged array is used on-chain and as the plaintext before sealing. */
export function cip179AnswerItems(
  answers: readonly Cip179Answer[],
): Cip179Metadatum[] {
  if (answers.length === 0) throw new RangeError('No CIP-179 answer items');
  return answers.map((answer) => {
    let value: Cip179Metadatum;
    switch (answer.type) {
      case 0:
      case 4:
        value = answer.value;
        break;
      case 1:
        value = answer.option;
        break;
      case 2:
      case 3:
        value = answer.options;
        break;
      case 5:
      case 6:
        value = answer.pairs;
        break;
      default:
        throw new TypeError('Unknown CIP-179 answer type');
    }
    const item = [answer.type, answer.question, value];
    assertAnswerMetadatum(item);
    return item;
  });
}
