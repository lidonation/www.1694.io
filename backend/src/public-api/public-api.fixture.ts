import { Global, type INestApplication, Module } from '@nestjs/common';
import { Answers } from './answers';
import type { PublicApiHttpOptions } from './public-api.http';

/** The kept answers alone, without the Redis and the switch of the real guards. */
@Global()
@Module({ providers: [Answers], exports: [Answers] })
export class AnswersModule {}

/** Drops the kept answers, so the next request reads its source again. */
export const forgetAnswers = (app: INestApplication) =>
  void Object.assign(app.get(Answers), new Answers());

/** Switched on, without a limit and without counts: for tests of something else. */
export const openGuards: Pick<
  PublicApiHttpOptions,
  'isOn' | 'limiter' | 'usage'
> = {
  isOn: () => Promise.resolve(true),
  limiter: { count: () => Promise.resolve({ wait: 0, windows: [] }) },
  usage: { record: () => {} },
};
