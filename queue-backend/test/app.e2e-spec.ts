import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { AppModule } from '../src/app.module';
import { Queues } from '../src/queue.types';

describe('queue application (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('registers the treasury scheduler on the live BullMQ connection', async () => {
    const queue = app.get<Queue>(getQueueToken(Queues.TREASURY_HISTORY));
    expect(
      await queue.getJobScheduler('treasury-history-recurring'),
    ).toMatchObject({
      name: 'treasury-history-job',
      pattern: '*/15 * * * *',
    });
  });
});
