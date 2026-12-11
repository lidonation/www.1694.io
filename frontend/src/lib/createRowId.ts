/**
 * Unique key for client-side form rows. crypto.randomUUID only exists in
 * secure contexts (HTTPS, localhost); getRandomValues works everywhere.
 */
export function createRowId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}
