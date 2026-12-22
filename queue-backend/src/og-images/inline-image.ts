import sharp from 'sharp';

/** A photo or logo bigger than this draws initials instead. */
export const MAX_PHOTO_BYTES = 1_000_000;

/** Wider or taller than this draws initials: decoding it would cost far more than its bytes. */
export const MAX_PHOTO_SIDE = 2048;

/** A converted photo is drawn far smaller than this, so larger only costs memory. */
const CONVERTED_SIDE = 512;

/** Pixel size from a PNG IHDR or a JPEG start-of-frame; null when unreadable. */
export function photoSide(bytes: Uint8Array, mime: string): number | null {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png')
    return view.length >= 24
      ? Math.max(view.readUInt32BE(16), view.readUInt32BE(20))
      : null;
  let at = 2;
  while (at + 9 < view.length) {
    if (view[at] !== 0xff) return null;
    const marker = view[at + 1];
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return Math.max(view.readUInt16BE(at + 5), view.readUInt16BE(at + 7));
    at += 2 + view.readUInt16BE(at + 2);
  }
  return null;
}

/** PNG or JPEG by its magic bytes; satori draws nothing else reliably. */
export function photoMime(bytes: Uint8Array): string | null {
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  )
    return 'image/png';
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return 'image/jpeg';
  return null;
}

function isWebp(bytes: Buffer) {
  return (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  );
}

/** A WebP photo as a PNG satori can draw; null when it is too wide, too tall or broken. */
async function webpAsPng(bytes: Buffer): Promise<Buffer | null> {
  try {
    const photo = sharp(bytes, {
      limitInputPixels: MAX_PHOTO_SIDE * MAX_PHOTO_SIDE,
    });
    const { width, height } = await photo.metadata();
    if (Math.max(width, height) > MAX_PHOTO_SIDE) return null;
    return await photo
      .resize(CONVERTED_SIDE, CONVERTED_SIDE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

/** Reads a body up to `max` bytes; null when it is larger. */
async function readCapped(response: Response, max: number) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * An SVG document by its opening tag; only for files the site ships itself.
 * satori throws on one without a size, which would fail the whole card.
 */
function isSvg(bytes: Uint8Array) {
  const tag =
    /^\uFEFF?\s*(?:(?:<\?xml|<!DOCTYPE svg)[^>]*>\s*|<!--[\s\S]*?-->\s*)*<svg(\s[^>]*)>/.exec(
      Buffer.from(bytes).toString('utf8', 0, 4096),
    )?.[1] ?? '';
  return (
    /\sviewBox=/.test(tag) || (/\swidth=/.test(tag) && /\sheight=/.test(tag))
  );
}

/**
 * The response as a `data:` URI the kit can draw, or null when it is missing,
 * too big or not a drawable format. `svg` admits vector files, which carry
 * markup, so only trusted sources may set it.
 */
export async function inlineImage(
  response: Response,
  { svg = false }: { svg?: boolean } = {},
): Promise<string | null> {
  if (!response.ok) return null;
  const bytes = await readCapped(response, MAX_PHOTO_BYTES);
  if (!bytes) return null;
  if (svg && isSvg(bytes))
    return `data:image/svg+xml;base64,${bytes.toString('base64')}`;
  if (isWebp(bytes)) {
    const png = await webpAsPng(bytes);
    return png && `data:image/png;base64,${png.toString('base64')}`;
  }
  const mime = photoMime(bytes);
  if (!mime) return null;
  const side = photoSide(bytes, mime);
  if (side === null || side < 1 || side > MAX_PHOTO_SIDE) return null;
  return `data:${mime};base64,${bytes.toString('base64')}`;
}
