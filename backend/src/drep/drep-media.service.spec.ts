import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MetadataValidationStatus as Status } from 'src/common/types';
import { DrepMediaService } from './drep-media.service';
import { MetadataFetcher, MetadataFetchError } from './metadata-fetcher';

const CID = 'QmY8c3DKLZ8thmWxDZc7poV19TN2fxWYL5JkScd2cxLnNp';
const picture = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#36c' } })
    .webp()
    .toBuffer();
const statusOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 200,
    (error: { getStatus(): number }) => error.getStatus(),
  );

describe('DrepMediaService', () => {
  const fetch = vi.fn<MetadataFetcher['fetch']>();
  let service: DrepMediaService;
  beforeEach(() => {
    fetch.mockReset();
    service = new DrepMediaService({ fetch } as unknown as MetadataFetcher);
  });
  afterEach(() => vi.useRealTimers());

  it('answers a square WebP of at most 256 px', async () => {
    fetch.mockResolvedValueOnce(await picture(1600, 900));
    const large = await service.read('https://example.org/a.webp');
    expect(await sharp(large.bytes).metadata()).toMatchObject({
      format: 'webp',
      width: 256,
      height: 256,
    });
    fetch.mockResolvedValueOnce(await picture(40, 40));
    const small = await service.read('https://example.org/b.webp');
    expect(await sharp(small.bytes).metadata()).toMatchObject({
      width: 40,
      height: 40,
    });
    fetch.mockResolvedValueOnce(await picture(400, 100));
    const wide = await service.read('https://example.org/c.webp');
    expect(await sharp(wide.bytes).metadata()).toMatchObject({
      width: 100,
      height: 100,
    });
  });

  it('allows more pixels only where decoding them is cheap', async () => {
    const huge = sharp({
      create: { width: 9000, height: 9000, channels: 3, background: '#36c' },
    });
    fetch.mockResolvedValueOnce(await huge.clone().jpeg().toBuffer());
    const jpeg = await service.read('https://example.org/huge.jpg');
    expect(await sharp(jpeg.bytes).metadata()).toMatchObject({ width: 256 });
    for (const body of [
      await huge.clone().jpeg({ progressive: true }).toBuffer(),
      await huge.clone().png().toBuffer(),
    ]) {
      fetch.mockResolvedValueOnce(body);
      const url = `https://example.org/${fetch.mock.calls.length}`;
      expect(await statusOf(service.read(url))).toBe(422);
    }
  }, 30_000);

  it('never hands markup or other formats to a decoder', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    );
    await expect(sharp(svg).metadata()).rejects.toThrow('unsupported');
    const tiff = await sharp(await picture(9, 9))
      .tiff()
      .toBuffer();
    fetch.mockResolvedValueOnce(tiff);
    expect(await statusOf(service.read('https://example.org/a.tiff'))).toBe(
      422,
    );
  });

  it('accepts every listed format', async () => {
    const image = sharp(await picture(40, 40));
    for (const format of ['png', 'jpeg', 'webp', 'gif', 'avif'] as const) {
      fetch.mockResolvedValueOnce(
        await image.clone().toFormat(format).toBuffer(),
      );
      const { bytes } = await service.read(`https://example.org/a.${format}`);
      expect((await sharp(bytes).metadata()).format, format).toBe('webp');
    }
  });

  it('refuses files that are not accepted pictures', async () => {
    for (const body of [
      Buffer.from('<html><script>1</script></html>'),
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
      ),
      (await picture(300, 300)).subarray(0, 40),
    ]) {
      fetch.mockResolvedValueOnce(body);
      const url = `https://example.org/${fetch.mock.calls.length}`;
      expect(await statusOf(service.read(url))).toBe(422);
    }
  });

  it('never connects to a private address', async () => {
    const real = new DrepMediaService(
      new MetadataFetcher(new ConfigService({})),
    );
    for (const url of [
      'http://127.0.0.1:6379/',
      'https://10.0.0.1/a.png',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/a.png',
      'file:///etc/passwd',
      'nonsense',
    ])
      expect(await statusOf(real.read(url)), url).toBe(400);
  });

  it('maps download failures', async () => {
    for (const [status, code] of [
      [Status.URL_NOT_ALLOWED, 400],
      [Status.FILE_TOO_LARGE, 422],
      [Status.URL_NOT_FOUND, 502],
    ] as const) {
      fetch.mockRejectedValueOnce(new MetadataFetchError(status));
      expect(await statusOf(service.read(`https://x.org/${code}`))).toBe(code);
    }
    fetch.mockRejectedValueOnce(new Error('ECONNRESET'));
    expect(await statusOf(service.read('https://x.org/reset'))).toBe(502);
  });

  it('reads IPFS pictures from the configured gateway and marks them immutable', async () => {
    const body = await picture(40, 40);
    for (const url of [
      `ipfs://${CID}/a.png`,
      `https://ipfs.io/ipfs/${CID}/a.png`,
      `https://dweb.link/ipfs/${CID}/a.png`,
      `https://ipfs.io/ipfs/${CID}/a.png#top`,
    ]) {
      const fresh = new DrepMediaService({
        fetch,
      } as unknown as MetadataFetcher);
      fetch.mockResolvedValueOnce(body);
      expect((await fresh.read(url)).immutable, url).toBe(true);
      expect(fetch.mock.lastCall?.[0]).toBe(`ipfs://${CID}/a.png`);
    }
    const v1 = 'bafkreifjmevd6rhueyjxvi6uydesjdmdxhns2upr5367xvvadv2orctymm';
    fetch.mockResolvedValueOnce(body);
    await service.read(`https://${v1}.ipfs.dweb.link/?filename=a.png`);
    expect(fetch.mock.lastCall?.[0]).toBe(`ipfs://${v1}/?filename=a.png`);
    fetch.mockResolvedValueOnce(body);
    expect((await service.read('http://example.org/a.png#b')).immutable).toBe(
      false,
    );
    expect(fetch.mock.lastCall?.[0]).toBe('https://example.org/a.png');
  });

  it('downloads a picture once for simultaneous and repeated requests', async () => {
    fetch.mockResolvedValue(await picture(40, 40));
    const url = 'https://example.org/a.png';
    await Promise.all([service.read(url), service.read(url)]);
    await service.read(url);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retries a failed picture after a minute', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    fetch.mockRejectedValue(new MetadataFetchError(Status.URL_NOT_FOUND));
    const url = 'https://example.org/a.png';
    await statusOf(service.read(url));
    await statusOf(service.read(url));
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 61_000);
    await statusOf(service.read(url));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('runs at most 8 downloads at once', async () => {
    const body = await picture(40, 40);
    let running = 0;
    let peak = 0;
    fetch.mockImplementation(async () => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return body;
    });
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        service.read(`https://example.org/${i}`),
      ),
    );
    expect(peak).toBe(8);
    expect(fetch).toHaveBeenCalledTimes(30);
  });

  it('turns requests away when the queue is full, and recovers', async () => {
    const body = await picture(40, 40);
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    fetch.mockImplementation(() => gate.then(() => body));
    const queued = Array.from({ length: 208 }, (_, i) =>
      service.read(`https://example.org/${i}`),
    );
    const extra = 'https://example.org/extra';
    expect(await statusOf(service.read(extra))).toBe(503);
    open();
    await Promise.all(queued);
    expect(await statusOf(service.read(extra))).toBe(200);
  });
});
