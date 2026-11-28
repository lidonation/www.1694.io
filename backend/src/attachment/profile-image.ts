import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Response } from 'express';
import { z } from 'zod';
import { PROFILE_LIMITS as L } from 'src/common/profile-limits';

export const profileImageMime = (
  buffer: Buffer,
): 'image/png' | 'image/jpeg' | undefined => {
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return 'image/png';
  if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')))
    return 'image/jpeg';
};
export const profileImageSchema = z
  .custom<Express.Multer.File>(
    (file) =>
      Boolean(
        file &&
        typeof file === 'object' &&
        'buffer' in file &&
        Buffer.isBuffer(file.buffer) &&
        profileImageMime(file.buffer),
      ),
    'Upload a JPG or PNG image; the file content must match',
  )
  .refine(
    (file) => file.buffer.length <= L.imageBytes,
    `Image must be at most ${L.imageBytes} bytes`,
  );

@Catch(PayloadTooLargeException)
export class ProfileImageSizeFilter implements ExceptionFilter {
  catch(_error: PayloadTooLargeException, host: ArgumentsHost) {
    const message = `Image must be at most ${L.imageBytes} bytes`;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(413)
      .json({
        statusCode: 413,
        error: 'Payload Too Large',
        message,
        issues: [
          { location: 'body', path: 'attachment', code: 'too_big', message },
        ],
      });
  }
}
