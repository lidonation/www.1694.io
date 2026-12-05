import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Jimp } from 'jimp';
import { validateEntityLogo } from './entity-logo';
const file = (buffer: Buffer) =>
  ({
    buffer,
    mimetype: 'image/png',
    originalname: 'logo.png',
  }) as Express.Multer.File;
describe('entity logo content validation', () => {
  it('decodes an adequate PNG, never trusting its filename or declared MIME', async () => {
    const bytes = await new Jimp({
      width: 256,
      height: 256,
      color: 0xff0000ff,
    }).getBuffer('image/png');
    expect((await validateEntityLogo(file(bytes))).subarray(0, 8)).toEqual(
      bytes.subarray(0, 8),
    );
  });
  it('accepts a valid PNG at the 1 MB upload boundary and normalizes it', async () => {
    const png = await new Jimp({ width: 256, height: 256 }).getBuffer(
      'image/png',
    );
    const data = Buffer.alloc(1_000_000 - png.length - 12, 97);
    data.write('Comment\0');
    const chunk = Buffer.alloc(data.length + 12);
    chunk.writeUInt32BE(data.length, 0);
    chunk.write('tEXt', 4);
    data.copy(chunk, 8);
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
    const bytes = Buffer.concat([
      png.subarray(0, -12),
      chunk,
      png.subarray(-12),
    ]);
    expect((await validateEntityLogo(file(bytes))).length).toBeLessThan(
      1_000_000,
    );
  });
  it('refuses SVG, forged PNG, too small, corrupt and oversized bytes with the logo field', async () => {
    const small = await new Jimp({ width: 255, height: 256 }).getBuffer(
      'image/png',
    );
    for (const bytes of [
      Buffer.from('<svg width="256" height="256"/>'),
      Buffer.from('<html>fake PNG</html>'),
      small,
      Buffer.alloc(1_000_001),
      Buffer.from('89504e470d0a1a0a', 'hex'),
    ]) {
      await expect(validateEntityLogo(file(bytes))).rejects.toMatchObject({
        response: { issues: [expect.objectContaining({ path: 'logo' })] },
      });
    }
  });
});
