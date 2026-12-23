import { getQueueToken } from '@nestjs/bullmq';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import type { DynamicModule, Provider, Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module';
import { OG_QUEUE } from '../og-images/queue';
import schedules from '../scheduler/recurring-jobs.json';
import { QUEUE_LIST } from './queue-list';
import { QueuesModule } from './queues.module';

type ModuleEntry = Type | DynamicModule | Promise<DynamicModule>;

const metadata = <T>(key: string, module: Type) =>
  (Reflect.getMetadata(key, module) as T[] | undefined) ?? [];

/** Every provider in the app's module tree, so a worker in a new module is checked too. */
async function providersOf(
  entry: ModuleEntry,
  seen = new Set<Type>(),
): Promise<Provider[]> {
  const loaded = await entry;
  const dynamic = 'module' in loaded ? loaded : undefined;
  const module = dynamic?.module ?? (loaded as Type);
  const known = seen.has(module);
  seen.add(module);
  const imports = [
    ...(known ? [] : metadata<ModuleEntry>('imports', module)),
    ...((dynamic?.imports ?? []) as ModuleEntry[]),
  ];
  const nested: Provider[] = [];
  for (const child of imports) nested.push(...(await providersOf(child, seen)));
  return [
    ...(known ? [] : metadata<Provider>('providers', module)),
    ...(dynamic?.providers ?? []),
    ...nested,
  ];
}

const findWorkers = async () =>
  (await providersOf(AppModule))
    .filter(
      (provider) =>
        typeof provider === 'function' &&
        Reflect.hasMetadata('bullmq:processor_metadata', provider),
    )
    .map((provider) => ({
      queue: (
        Reflect.getMetadata('bullmq:processor_metadata', provider) as {
          name: string;
        }
      ).name,
      options: Reflect.getMetadata('bullmq:worker_metadata', provider) as
        { metrics?: { maxDataPoints: number } } | undefined,
    }));

let workers: Awaited<ReturnType<typeof findWorkers>>;
beforeAll(async () => {
  workers = await findWorkers();
});

it('puts every queue that has a worker or a schedule on the dashboard', async () => {
  const setQueues = vi.spyOn(ExpressAdapter.prototype, 'setQueues');
  const builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      BullBoardModule.forRoot({ route: '/', adapter: ExpressAdapter }),
      QueuesModule,
    ],
  });
  for (const { name } of QUEUE_LIST)
    builder
      .overrideProvider(getQueueToken(name))
      .useValue({ name, opts: {}, metaValues: { version: 'bullmq' } });
  const app = (await builder.compile()).createNestApplication();
  await app.init();
  const board = setQueues.mock.lastCall[0];
  await app.close();

  expect(workers.map((worker) => worker.queue)).toContain(OG_QUEUE);
  for (const queue of [
    ...workers.map((worker) => worker.queue),
    ...schedules.map((schedule) => schedule.queue),
  ])
    expect([...board.keys()]).toContain(queue);
  expect(
    [...board.values()].map((adapter) => adapter.getDisplayName()),
  ).toEqual(QUEUE_LIST.map(({ title }) => title));
});

it('gives every scheduled job a plain name', () => {
  for (const { queue, name } of schedules)
    expect(QUEUE_LIST.find((info) => info.name === queue)?.jobs).toHaveProperty(
      name,
    );
});

it('counts the failures of every worker', () => {
  const uncounted = workers.filter(
    ({ options }) => !options?.metrics?.maxDataPoints,
  );
  expect(uncounted.map(({ queue }) => queue)).toEqual([]);
});
