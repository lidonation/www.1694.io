import { beforeAll, describe, expect, it } from 'vitest';
import { Jimp, JimpMime } from 'jimp';
import { validateUpload } from './upload-validation';

describe('server upload content allowlist', () => {
  let png: Buffer;
  let jpeg: Buffer;
  beforeAll(async () => {
    const image = new Jimp({ width: 1, height: 1, color: 0xffffffff });
    png = await image.getBuffer(JimpMime.png);
    jpeg = await image.getBuffer(JimpMime.jpeg);
  });
  const file = (bytes: Buffer) =>
    ({
      buffer: bytes,
      originalname: 'false-type.svg',
      mimetype: 'text/html',
      size: bytes.length,
    }) as Express.Multer.File;
  it.each([
    ['image/png', () => png],
    ['image/jpeg', () => jpeg],
    [
      'image/gif',
      () =>
        Buffer.from(
          'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
          'base64',
        ),
    ],
    [
      'image/webp',
      () =>
        Buffer.from(
          '524946461600000057454250565038200a0000003001009d012a01000100',
          'hex',
        ),
    ],
    ['application/pdf', () => Buffer.from('%PDF-1.7\n')],
  ] as const)(
    'uses the %s bytes rather than filename or declared MIME',
    async (mime, bytes) => {
      await expect(validateUpload(file(bytes()))).resolves.toBe(mime);
      if (mime === 'application/pdf')
        await expect(validateUpload(file(bytes()), true)).rejects.toMatchObject(
          { status: 400 },
        );
      else
        await expect(validateUpload(file(bytes()), true)).resolves.toBe(mime);
    },
  );
});
