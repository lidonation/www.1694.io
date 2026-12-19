/** How many uploads each store keeps; older ones are dropped first. */
export const REMEMBERED_UPLOADS_LIMIT = 20;

/** Uploads remembered under `key`, as content hash → hosted URL. */
export function readRememberedUploads(key: string): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  } catch {
    return {};
  }
}

/** The hosted URL remembered for `hash`, or null. */
export function rememberedUpload(key: string, hash: string): string | null {
  return readRememberedUploads(key)[hash] ?? null;
}

/** Remembers an upload by content hash, keeping only the most recent ones. */
export function rememberUpload(key: string, hash: string, url: string) {
  try {
    const entries = Object.entries(readRememberedUploads(key)).filter(
      ([known]) => known !== hash,
    );
    entries.push([hash, url]);
    localStorage.setItem(
      key,
      JSON.stringify(
        Object.fromEntries(entries.slice(-REMEMBERED_UPLOADS_LIMIT)),
      ),
    );
  } catch {
    /* Without storage an upload is reused only during this visit. */
  }
}
