import { OptionalJwtAuthGuard } from 'src/auth/guards/optional-jwt.guard';
import { MetadataRateGuard } from 'src/drep/metadata-rate.guard';
import { expect } from 'vitest';
import {
  ExecutionContext,
  INestApplication,
  Provider,
  Type,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';

/**
 * Boots one controller over HTTP with mocked services and the JWT guard
 * opened (authentication/rate-limit denial is covered separately), so request validation can be exercised end to end in unit tests.
 * `session` is attached as `req.user` when given.
 */
export const createValidationTestApp = async (
  controller: Type<unknown>,
  providers: Provider[],
  session?: { stakeKey: string },
): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    controllers: [controller],
    providers,
  })
    .overrideGuard(MetadataRateGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(OptionalJwtAuthGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate: (context: ExecutionContext) => {
        if (session)
          context.switchToHttp().getRequest<{ user?: unknown }>().user =
            session;
        return true;
      },
    })
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
};

/** Asserts the 400 body shape produced by ZodValidationPipe. */
export const expectValidationError = (
  body: Record<string, unknown>,
  location: string,
  path: string,
) => {
  expect(body).toMatchObject({
    statusCode: 400,
    error: 'Bad Request',
    message: expect.stringContaining(`Invalid request ${location}:`),
  });
  expect(body.issues).toEqual(
    expect.arrayContaining([expect.objectContaining({ location, path })]),
  );
};
