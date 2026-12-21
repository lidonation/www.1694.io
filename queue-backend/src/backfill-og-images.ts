import { Logger, Module, type LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Queue } from 'bullmq';
import { configModule, databaseModule } from './common/database-options';
import { redisConnection } from './common/redis-connection';
import {
  enqueueOgBackfill,
  parseOgBackfillArgs,
  planOgBackfill,
} from './og-images/og-backfill';
import { OgImageStore } from './og-images/og-image.store';
import { checkedOgTypes } from './og-images/og-type';
import { OG_QUEUE } from './og-images/queue';
import { OG_TYPE_DEFINITIONS } from './og-images/types';
import { DEFAULT_ATTEMPTS } from './queue.constants';

/** Config, the database and the image store only: no worker or scheduler starts. */
@Module({
  imports: [configModule(), databaseModule()],
  providers: [OgImageStore],
})
class OgBackfillModule {}

// Logs go to stderr so stdout carries only the JSON report.
const write = (message: unknown, context?: unknown) =>
  process.stderr.write(
    `${typeof context === 'string' ? `[${context}] ` : ''}${
      message instanceof Error
        ? message.message
        : typeof message === 'string'
          ? message
          : JSON.stringify(message)
    }\n`,
  );
const stderrLogger: LoggerService = { log: write, warn: write, error: write };

/**
 * One-off OG backfill (#802): queue a render of every public object, spaced
 * out so the worker keeps up with change events. Prints a JSON report; exits
 * 2 when a type could not be listed, 1 on any other error.
 */
async function main() {
  const args = parseOgBackfillArgs(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(OgBackfillModule, {
    logger: stderrLogger,
  });
  const queue = args.dryRun
    ? null
    : new Queue(OG_QUEUE, {
        connection: redisConnection(app.get(ConfigService)),
        defaultJobOptions: { attempts: DEFAULT_ATTEMPTS },
      });
  try {
    const store = app.get(OgImageStore);
    const plan = await planOgBackfill(
      checkedOgTypes(OG_TYPE_DEFINITIONS),
      (type) => store.ids(type),
      args.types,
    );
    const queued = queue
      ? await enqueueOgBackfill(queue as never, plan, args)
      : { queued: 0, lastDelayMs: 0 };
    const report = {
      dryRun: args.dryRun,
      spacingMs: args.spacingMs,
      ...queued,
      types: plan.map(({ type, ids, error }) => ({
        type,
        objects: ids.length,
        ...(error ? { error } : {}),
      })),
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (plan.some((entry) => entry.error)) process.exitCode = 2;
  } finally {
    await queue?.close();
    await app.close();
  }
}

if (require.main === module)
  main().catch((error: unknown) => {
    Logger.error(
      error instanceof Error ? error.message : 'OG backfill failed',
      'OgBackfill',
    );
    process.exitCode = 1;
  });
