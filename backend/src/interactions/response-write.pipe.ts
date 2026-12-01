import { ArgumentMetadata, PayloadTooLargeException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation';
export class ResponseWritePipe<
  T extends z.ZodType,
> extends ZodValidationPipe<T> {
  transform(value: unknown, metadata?: ArgumentMetadata): z.output<T> {
    if (
      value &&
      typeof value === 'object' &&
      'comment' in value &&
      typeof value.comment === 'string' &&
      value.comment.length > 50000
    )
      throw new PayloadTooLargeException(
        'This response is too long to send. The most the server accepts is 50,000 characters.',
      );
    return super.transform(value, metadata);
  }
}
