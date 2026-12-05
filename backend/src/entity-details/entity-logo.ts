import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Jimp } from 'jimp';
import { validateUpload } from '../attachment/upload-validation';
import { ENTITY_LOGO_BYTES } from './entity-details.contract';
export const logoError = (message: string) =>
  new BadRequestException({
    statusCode: 400,
    message: `logo: ${message}`,
    issues: [{ location: 'body', path: 'logo', code: 'custom', message }],
  });
export async function validateEntityLogo(
  file: Express.Multer.File,
): Promise<Buffer> {
  if (!file?.buffer?.length || file.buffer.length > ENTITY_LOGO_BYTES)
    throw logoError(
      'Upload a PNG of at most 1 MB. SVG files are not accepted.',
    );
  try {
    if ((await validateUpload(file, true)) !== 'image/png')
      throw new Error('PNG required');
    // Bound decoded memory before invoking the image decoder; re-encoding drops ancillary payloads.
    if (file.buffer.length < 24) throw new Error('Invalid PNG');
    const width = file.buffer.readUInt32BE(16),
      height = file.buffer.readUInt32BE(20);
    if (width < 256 || height < 256 || width * height > 16_777_216)
      throw new Error('Dimensions');
    const image = await Jimp.read(file.buffer);
    if (image.width !== width || image.height !== height)
      throw new Error('Dimensions');
    const bytes = await image.getBuffer('image/png');
    if (bytes.length > ENTITY_LOGO_BYTES) throw new Error('Size');
    return bytes;
  } catch {
    throw logoError(
      'Upload a valid PNG, at least 256×256 px, at most 16 megapixels and 1 MB. SVG files are not accepted.',
    );
  }
}
@Catch(PayloadTooLargeException)
export class EntityLogoSizeFilter implements ExceptionFilter {
  catch(_error: PayloadTooLargeException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        ...(logoError('The logo limit is 1 MB.').getResponse() as object),
        statusCode: 413,
      });
  }
}
