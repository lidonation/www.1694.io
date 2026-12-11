/** Shared with the note/response renderer (#344); no server-only imports. */
export const UPLOAD_DEFAULT_API_ORIGIN = 'https://api.1694.io';
export const UPLOAD_API_PATH = '/attachments/files/';
export const LEGACY_UPLOAD_PATH = '/attachments/';
export const UPLOAD_MAX_BYTES = 10_000_000;
export const UPLOAD_UNUSED_MAX_BYTES = 100_000_000;
export const UPLOAD_HOURLY_MAX = 20;
export const UPLOAD_QUOTA_MESSAGE =
  'You have reached the upload limit. Try again later.';
export const UPLOAD_MIMES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
] as const;
export type UploadMime = (typeof UPLOAD_MIMES)[number];
export interface UploadReceipt {
  id: number;
  publicId: string;
  name: string;
  url: string;
  mediaType: UploadMime;
  sizeBytes: number;
  legacyUrl?: string;
}
const uuid =
  '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const isUploadId = (value: string) =>
  new RegExp(`^${uuid}$`, 'i').test(value);
export const uploadPath = (publicId: string) => {
  if (!isUploadId(publicId)) throw new Error('Invalid upload id');
  return `${UPLOAD_API_PATH}${publicId}`;
};
export function legacyUploadPath(name: string): string | undefined {
  if (
    !name ||
    name.length > 512 ||
    name === '.' ||
    name === '..' ||
    /[/\\]/.test(name)
  )
    return;
  try {
    return `${LEGACY_UPLOAD_PATH}${encodeURIComponent(name)}`;
  } catch {
    return undefined;
  }
}
/** A legacy alias is one encoded file name under the old address; no nesting, query or other host. */
export function isLegacyUploadPath(path: string): boolean {
  if (!path.startsWith(LEGACY_UPLOAD_PATH)) return false;
  try {
    return (
      legacyUploadPath(
        decodeURIComponent(path.slice(LEGACY_UPLOAD_PATH.length)),
      ) === path
    );
  } catch {
    return false;
  }
}
/** The configured API origin is trusted; a document's location/referrer is not. */
export function isUploadAddress(address: string, apiOrigin: string): boolean {
  try {
    const base = new URL(apiOrigin);
    const url = new URL(address, base);
    return (
      url.origin === base.origin &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      new RegExp(`^${UPLOAD_API_PATH}${uuid}$`, 'i').test(url.pathname)
    );
  } catch {
    return false;
  }
}
