import {
  applyDecorators,
  BadRequestException,
  type CallHandler,
  createParamDecorator,
  type ExecutionContext,
  Get,
  type NestInterceptor,
  HttpException,
  HttpStatus,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map } from 'rxjs';
import type { z } from 'zod';
import { toValidationErrorBody } from 'src/common/validation';
import type { ErrorAnswer, RouteDefinition } from './contract';
import { withoutContacts } from './contacts';
import { withoutStakeAddresses } from './stake-address';

export const ROUTE_DEFINITION = 'public-api:route';

const definitionOf = (context: ExecutionContext) =>
  Reflect.getMetadata(
    ROUTE_DEFINITION,
    context.getHandler(),
  ) as RouteDefinition;

/** Lets out only what the definition names, and never a stake address. */
class AnswerInterceptor implements NestInterceptor<unknown, unknown> {
  intercept(context: ExecutionContext, next: CallHandler<unknown>) {
    const { output, cacheSeconds, hidesContacts } = definitionOf(context);
    return next.handle().pipe(
      map((value) => {
        const picked = withoutStakeAddresses(output.parse(value));
        const answer = hidesContacts ? withoutContacts(picked) : picked;
        // Set last, so no error is ever cached.
        context
          .switchToHttp()
          .getResponse<Response>()
          .setHeader('Cache-Control', `public, max-age=${cacheSeconds}`);
        return answer;
      }),
    );
  }
}

/** Serves a definition from the method it is put on. */
export const PublicRoute = (definition: RouteDefinition) =>
  applyDecorators(
    SetMetadata(ROUTE_DEFINITION, definition),
    Get(definition.path.replace(/\{(\w+)\}/g, ':$1')),
    UseInterceptors(AnswerInterceptor),
  );

/** An input that is well formed but names nothing. */
export const unknownInput = (path: string, message: string) =>
  new BadRequestException({
    statusCode: 400,
    message,
    issues: [{ location: 'query', path, message }],
  } satisfies ErrorAnswer);

/** The record at this path was replaced. `location` is a path under `/v1`. */
export class RecordReplaced extends HttpException {
  constructor(readonly location: `/v1/${string}`) {
    super('Another record replaced this one', HttpStatus.TEMPORARY_REDIRECT);
  }
}

function accepted(
  schema: z.ZodObject,
  value: unknown,
  type: 'param' | 'query',
): Record<string, unknown> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const { message, issues } = toValidationErrorBody(result.error, { type });
  throw new BadRequestException({
    statusCode: 400,
    message,
    issues: issues.map(({ path, message }) => ({
      location: type,
      path,
      message,
    })),
  } satisfies ErrorAnswer);
}

/** The checked input of the route: its path and query values in one object. */
export const Input = createParamDecorator(
  (_: unknown, context: ExecutionContext) => {
    const { params, query } = definitionOf(context);
    const request = context.switchToHttp().getRequest<Request>();
    return {
      ...accepted(params, request.params, 'param'),
      ...accepted(query, request.query, 'query'),
    };
  },
);
