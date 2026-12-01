import { ArgumentMetadata, PayloadTooLargeException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation';
import { SOURCE_CEILING, SOURCE_TOO_LONG } from './source-ceiling';
export class ResponseWritePipe<
  T extends z.ZodType,
> extends ZodValidationPipe<T> {
  transform(value: unknown, metadata?: ArgumentMetadata): z.output<T> {
    if (
      value &&
      typeof value === 'object' &&
      'comment' in value &&
      typeof value.comment === 'string' &&
      value.comment.length > SOURCE_CEILING
    )
      throw new PayloadTooLargeException(SOURCE_TOO_LONG);
    return super.transform(value, metadata);
  }
}
