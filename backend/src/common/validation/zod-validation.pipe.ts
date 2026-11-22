import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import { z } from 'zod';

/** One problem found in the request input, as returned in a 400 body. */
export interface ValidationIssue {
  /** Where the value came from: `body`, `query` or `param`. */
  location: string;
  /** Dotted path to the offending field, empty for the whole input. */
  path: string;
  /** Zod issue code, e.g. `invalid_type`, `too_small`, `unrecognized_keys`. */
  code: string;
  message: string;
}

/** Shape of every 400 produced by {@link ZodValidationPipe}. */
export interface ValidationErrorBody {
  statusCode: 400;
  error: 'Bad Request';
  /** Human readable summary; the frontend shows `response.data.message`. */
  message: string;
  issues: ValidationIssue[];
}

const describeLocation = (metadata?: ArgumentMetadata): string =>
  metadata?.type === 'custom' || !metadata?.type ? 'input' : metadata.type;

export const toValidationErrorBody = (
  error: z.ZodError,
  metadata?: ArgumentMetadata,
): ValidationErrorBody => {
  const location = describeLocation(metadata);
  const issues = error.issues.map((issue) => {
    const segments = [
      ...(metadata?.data ? [metadata.data] : []),
      ...issue.path.map(String),
    ];
    return {
      location,
      path: segments.join('.'),
      code: issue.code,
      message: issue.message,
    };
  });
  const summary = issues
    .map((issue) =>
      issue.path ? `${issue.path}: ${issue.message}` : issue.message,
    )
    .join('; ');
  return {
    statusCode: 400,
    error: 'Bad Request',
    message: `Invalid request ${location}: ${summary}`,
    issues,
  };
};

/**
 * Validates and transforms one request argument with a Zod schema
 * (the pattern from the Nest pipes guide). The parsed output replaces the
 * raw value, so defaults, coercions and stripped keys reach the handler.
 *
 * Use per argument: `@Body(new ZodValidationPipe(schema)) body: Input`.
 */
@Injectable()
export class ZodValidationPipe<
  TSchema extends z.ZodType = z.ZodType,
> implements PipeTransform<unknown, z.output<TSchema>> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown, metadata?: ArgumentMetadata): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException(
        toValidationErrorBody(result.error, metadata),
      );
    }
    return result.data;
  }
}
