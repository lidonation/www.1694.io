import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
  UnprocessableEntityException,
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

/** Shape of every 400 (and 422, see {@link ZodValidationOptions}) produced by {@link ZodValidationPipe}. */
export interface ValidationErrorBody {
  statusCode: 400 | 422;
  error: 'Bad Request' | 'Unprocessable Entity';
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

export interface ZodValidationOptions {
  /**
   * Fields a person writes (a reviewer's reason, a dispute's words). When every
   * issue is one of these left out or blank, the pipe answers 422 instead of 400.
   */
  required?: readonly string[];
}

const valueAt = (input: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (value, key) =>
      value !== null && typeof value === 'object'
        ? (value as Record<PropertyKey, unknown>)[key]
        : undefined,
    input,
  );

const left = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '');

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
  constructor(
    private readonly schema: TSchema,
    private readonly options: ZodValidationOptions = {},
  ) {}

  transform(value: unknown, metadata?: ArgumentMetadata): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const body = toValidationErrorBody(result.error, metadata);
      if (this.missingWords(result.error, value))
        throw new UnprocessableEntityException({
          ...body,
          statusCode: 422,
          error: 'Unprocessable Entity',
        });
      throw new BadRequestException(body);
    }
    return result.data;
  }

  private missingWords(error: z.ZodError, value: unknown) {
    const required = this.options.required ?? [];
    return (
      required.length > 0 &&
      error.issues.every(
        ({ path }) =>
          required.includes(String(path.at(-1))) && left(valueAt(value, path)),
      )
    );
  }
}
