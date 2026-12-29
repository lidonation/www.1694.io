import {
  applyDecorators,
  BadRequestException,
  type CallHandler,
  createParamDecorator,
  type ExecutionContext,
  Get,
  Injectable,
  type NestInterceptor,
  HttpException,
  HttpStatus,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { lastValueFrom, of } from 'rxjs';
import type { z } from 'zod';
import { toValidationErrorBody } from 'src/common/validation';
import { Answers } from './answers';
import type { ErrorAnswer, RouteDefinition } from './contract';
import { withoutContacts } from './contacts';
import { withoutStakeAddresses } from './stake-address';

export const ROUTE_DEFINITION = 'public-api:route';

const definitionOf = (context: ExecutionContext) =>
  Reflect.getMetadata(
    ROUTE_DEFINITION,
    context.getHandler(),
  ) as RouteDefinition;

/** Names in the query that the route does not have. They never change an answer. */
const hasUnknownQuery = ({ query }: RouteDefinition, request: Request) =>
  Object.keys(request.query).some((name) => !Object.hasOwn(query.shape, name));

/** Lets out only what the definition names, and never a stake address. */
@Injectable()
class AnswerInterceptor implements NestInterceptor<unknown, string> {
  constructor(private readonly answers: Answers) {}

  async intercept(context: ExecutionContext, next: CallHandler<unknown>) {
    const definition = definitionOf(context);
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const input = {
      ...accepted(definition.params, request.params, 'param'),
      ...accepted(definition.query, request.query, 'query'),
    };
    response.locals.input = input;
    const { body, etag, expires } = await this.answers.get(
      definition,
      input,
      async () => {
        const picked = withoutStakeAddresses(
          definition.output.parse(await lastValueFrom(next.handle())),
        );
        return definition.hidesContacts ? withoutContacts(picked) : picked;
      },
    );
    // Any word after a `?` would make one more copy at Cloudflare.
    const scope = hasUnknownQuery(definition, request) ? 'private' : 'public';
    const seconds = Math.max(Math.ceil((expires - Date.now()) / 1000), 0);
    // A script that sends `If-None-Match` gets a `no-cache` added by `fetch`, and
    // Express would then never answer 304.
    delete request.headers['cache-control'];
    // Set last, so no error is ever cached.
    response.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `${scope}, max-age=${seconds}`,
      ETag: etag,
    });
    return of(body);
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
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getResponse<Response>().locals.input as object,
);
