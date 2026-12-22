import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import sharp from 'sharp';
import { Slots } from 'src/common/slots';
import { MetadataValidationStatus as Status } from 'src/common/types';
import { MetadataFetcher, MetadataFetchError } from './metadata-fetcher';

const SIDE = 256;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_URL_BYTES = 2048;
const MAX_PIXELS = 40_000_000;
// A baseline JPEG is scaled down while it is read, so its size costs little.
const MAX_BASELINE_JPEG_PIXELS = 100_000_000;
const DECODE_TIMEOUT_S = 10;
const TIMEOUT_MS = 10_000;
const MAX_ACTIVE = 8;
// A tiny file can decode to hundreds of megabytes and hold a thread for seconds.
const MAX_DECODING = 2;
const MAX_WAITING = 200;
const MAX_CACHED = 500;
const CACHE_MS = 24 * 60 * 60_000;
const FAILURE_CACHE_MS = 60_000;
const publicGateway = /^https?:\/\/(?:ipfs\.io|dweb\.link)\/ipfs\/(.+)$/i;
const publicSubdomain = /^https?:\/\/([a-z2-7]+)\.ipfs\.dweb\.link(\/.*)?$/i;

// Any other file, SVG included, is refused before a decoder reads it. Applies to
// the whole process. AVIF is the only HEIF kind this build of sharp can decode.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['Png', 'Jpeg', 'Webp', 'Nsgif', 'Heif'].map(
    (format) => `VipsForeignLoad${format}`,
  ),
});

export type DrepPicture = { bytes: Buffer; immutable: boolean };
type Entry = { picture: Promise<DrepPicture>; expiresAt: number };

const unusable = () =>
  new UnprocessableEntityException('The file is not a picture we can show');

function source(assetUrl: string) {
  // A fragment is never sent to a host, and the fetcher refuses one.
  const address = assetUrl.replace(/#.*$/s, '');
  const path = publicGateway.exec(address)?.[1];
  if (path) return `ipfs://${path}`;
  const [, cid, rest = ''] = publicSubdomain.exec(address) ?? [];
  if (cid) return `ipfs://${cid.toLowerCase()}${rest}`;
  return address.replace(/^http:\/\//i, 'https://');
}

async function avatar(bytes: Buffer) {
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_BASELINE_JPEG_PIXELS });
    const { format, isProgressive, width, height } = await image.metadata();
    const cheap = format === 'jpeg' && !isProgressive;
    if (!cheap && width * height > MAX_PIXELS) throw unusable();
    const side = Math.min(SIDE, width, height);
    return await image
      .timeout({ seconds: DECODE_TIMEOUT_S })
      .autoOrient()
      .resize(side, side, { fit: 'cover' })
      .webp()
      .toBuffer();
  } catch {
    throw unusable();
  }
}

function asHttpError(error: unknown) {
  if (error instanceof HttpException) return error;
  const status = error instanceof MetadataFetchError ? error.status : null;
  if (status === Status.URL_NOT_ALLOWED)
    return new BadRequestException('This picture address is not allowed');
  if (status === Status.FILE_TOO_LARGE || status === Status.INCORRECT_FORMAT)
    return unusable();
  return new BadGatewayException('The picture could not be downloaded');
}

/** Small, safe copies of the pictures DReps publish. */
@Injectable()
export class DrepMediaService {
  private readonly cache = new Map<string, Entry>();
  private readonly logger = new Logger(DrepMediaService.name);
  private readonly downloads = new Slots(MAX_ACTIVE);
  private readonly decoding = new Slots(MAX_DECODING);

  constructor(private readonly fetcher: MetadataFetcher) {}

  async read(assetUrl: string): Promise<DrepPicture> {
    const url = source(assetUrl);
    const cached = this.cache.get(url);
    this.cache.delete(url);
    if (cached && Date.now() < cached.expiresAt) {
      this.cache.set(url, cached);
      return cached.picture;
    }
    // Not kept: the next request may find room.
    if (this.downloads.waiting >= MAX_WAITING)
      throw new ServiceUnavailableException('Too many pictures are loading');
    const entry: Entry = {
      picture: this.downloads.run(() => this.load(url)),
      expiresAt: Date.now() + CACHE_MS,
    };
    entry.picture.catch(() => {
      entry.expiresAt = Date.now() + FAILURE_CACHE_MS;
    });
    this.cache.set(url, entry);
    if (this.cache.size > MAX_CACHED)
      this.cache.delete(this.cache.keys().next().value as string);
    return entry.picture;
  }

  private async load(url: string): Promise<DrepPicture> {
    try {
      const bytes = await this.fetcher.fetch(url, TIMEOUT_MS, {
        maxBytes: MAX_BYTES,
        maxUrlBytes: MAX_URL_BYTES,
        accept: 'image/avif, image/webp, image/png, image/jpeg, image/gif',
      });
      return {
        bytes: await this.decoding.run(() => avatar(bytes)),
        immutable: url.startsWith('ipfs://'),
      };
    } catch (error) {
      const failure = asHttpError(error);
      if (failure instanceof BadGatewayException)
        this.logger.warn(
          `Picture download failed: ${JSON.stringify(url)} (${error instanceof Error ? error.message : String(error)})`,
        );
      throw failure;
    }
  }
}
