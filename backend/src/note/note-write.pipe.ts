import { ArgumentMetadata, PayloadTooLargeException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation';

/** The technical note ceiling is 413, without changing unrelated routes. */
export class NoteWritePipe<T extends z.ZodType> extends ZodValidationPipe<T> {
  transform(value: unknown, metadata?: ArgumentMetadata): z.output<T> {
    if (
      value &&
      typeof value === 'object' &&
      'content' in value &&
      typeof value.content === 'string' &&
      value.content.length > 50000
    ) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        error: 'Payload Too Large',
        message: 'Your note is too long. Use no more than 50,000 characters.',
        issues: [
          {
            location: 'body',
            path: 'content',
            code: 'too_big',
            message: 'Use no more than 50,000 characters.',
          },
        ],
      });
    }
    return super.transform(value, metadata);
  }
}
