import {
  applyDecorators,
  BadRequestException,
  type CallHandler,
  createParamDecorator,
  type ExecutionContext,
  Get,
  type NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map } from 'rxjs';
import type { z } from 'zod';
import { toValidationErrorBody } from 'src/common/validation';
import type { ErrorAnswer, RouteDefinition } from './contract';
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
    const { output, cacheSeconds } = definitionOf(context);
    return next.handle().pipe(
      map((value) => {
        const answer = withoutStakeAddresses(output.parse(value));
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
