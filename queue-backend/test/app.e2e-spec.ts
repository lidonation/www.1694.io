import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { RETIRED_QUEUES } from '../src/queue.types';
import { RETIRED_QUEUE_OPENER } from '../src/scheduler/job-scheduler.service';

describe('Queue application (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(() => app?.close());

  it('mounts the queue dashboard at the root', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect('Content-Type', /html/)
      .expect(200);
  });

  it('serves the dashboard assets and API from the root base path', async () => {
    const server = app.getHttpServer();
    const page = await request(server).get('/').expect(200);
    const script = /<script[^>]+src="([^"]+)"/.exec(page.text)?.[1];
    expect(script).toBeDefined();
    await request(server)
      .get(new URL(script ?? '', 'http://board/').pathname)
      .expect(200);
    await request(server)
      .get('/api/queues')
      .expect('Content-Type', /json/)
      .expect(200);
  });

  it('removes every retired chain-sync scheduler from the live BullMQ connection', async () => {
    // The same opener the scheduler retires them with.
    const open = app.get<(name: string) => Queue>(RETIRED_QUEUE_OPENER);
    for (const name of RETIRED_QUEUES) {
      const queue = open(name);
      try {
        expect(
          await queue.getJobScheduler(`${name}-recurring`),
        ).toBeUndefined();
      } finally {
        await queue.close();
      }
    }
  });
});
