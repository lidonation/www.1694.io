import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Response } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import { UPLOAD_MAX_BYTES, UPLOAD_MIMES } from './upload-contract';
import type { UploadMime } from './upload-contract';

export function uploadSizeError(sizeBytes: number, sizeIsLowerBound = false) {
  return new PayloadTooLargeException({
    statusCode: 413,
    error: 'Payload Too Large',
    sizeBytes,
    limitBytes: UPLOAD_MAX_BYTES,
    sizeIsLowerBound,
    message: `The file is ${sizeIsLowerBound ? 'more than ' : ''}${(sizeBytes / 1_000_000).toFixed(1)} MB. The limit is 10 MB.`,
    issues: [
      {
        location: 'body',
        path: 'attachment',
        code: 'too_big',
        message: 'The limit is 10 MB.',
      },
    ],
  });
}
export async function validateUpload(
  file: Express.Multer.File,
  imagesOnly = false,
): Promise<UploadMime> {
  if (!file?.buffer?.length)
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Invalid request body: attachment: a file is required',
      issues: [
        {
          location: 'body',
          path: 'attachment',
          code: 'invalid_type',
          message: 'A file is required',
        },
      ],
    });
  if (file.buffer.length > UPLOAD_MAX_BYTES)
    throw uploadSizeError(file.buffer.length);
  let mime: string | undefined;
  try {
    mime = (await fileTypeFromBuffer(file.buffer))?.mime;
  } catch {
    /* malformed bytes fail closed */
  }
  if (
    !UPLOAD_MIMES.includes(mime as UploadMime) ||
    (imagesOnly && mime === 'application/pdf')
  )
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: `Invalid request body: attachment: Upload a PNG, JPG, GIF or WebP${imagesOnly ? '' : ' or PDF'} file.`,
      issues: [
        {
          location: 'body',
          path: 'attachment',
          code: 'custom',
          message: 'The file content is not an allowed type.',
        },
      ],
    });
  return mime as UploadMime;
}
@Catch(PayloadTooLargeException)
export class UploadSizeFilter implements ExceptionFilter {
  catch(error: PayloadTooLargeException, host: ArgumentsHost) {
    const response = error.getResponse();
    // Multer stops at the limit: the rest of the file is deliberately not buffered or counted.
    const body =
      typeof response === 'object' && 'limitBytes' in response
        ? response
        : uploadSizeError(UPLOAD_MAX_BYTES + 1, true).getResponse();
    host.switchToHttp().getResponse<Response>().status(413).json(body);
  }
}
