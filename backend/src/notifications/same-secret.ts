import { timingSafeEqual } from 'node:crypto';

/** Compares two secrets in constant time; false when either is missing. */
export function sameSecret(
  actual: string | undefined,
  expected: string | undefined,
) {
  return Boolean(
    expected &&
    actual &&
    Buffer.byteLength(actual) === Buffer.byteLength(expected) &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected)),
  );
}
