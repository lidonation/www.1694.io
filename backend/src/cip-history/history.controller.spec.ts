import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import type { HistoryController } from './history.controller';
import { HistoryModule } from './history.module';

type HistoryPage = ReturnType<HistoryController['getPage']>;

describe('CIP history HTTP contract', () => {
  it('serves bounded chronological pages, a short last page and empty out-of-range pages', async () => {
    const module = await Test.createTestingModule({
      imports: [HistoryModule],
    }).compile();
    const app = module.createNestApplication();
    await app.init();
    const server = app.getHttpServer() as Server;
    const get = async (query = '') => {
      const result = await request(server)
        .get('/cip1694/history' + query)
        .expect(200);
      return result.body as HistoryPage;
    };
    try {
      expect(await get()).toMatchObject({ page: 1, pageSize: 20, total: 753 });
      const comments: HistoryPage['comments'] = [];
      for (let page = 1; page <= 38; page++) {
        const result = await get(`?page=${page}`);
        expect(result.comments).toHaveLength(page === 38 ? 13 : 20);
        comments.push(...result.comments);
      }
      expect(new Set(comments.map((c) => c.id)).size).toBe(753);
      expect(comments.filter((c) => c.kind === 'conversation')).toHaveLength(
        303,
      );
      expect(comments.filter((c) => c.kind === 'review')).toHaveLength(450);
      expect(comments.map((c) => c.createdAt)).toEqual(
        comments.map((c) => c.createdAt).sort(),
      );
      expect(comments.at(-1).createdAt).toMatch(/^2024-07-01/);
      expect((await get('?page=39')).comments).toEqual([]);
      expect((await get('?page=9007199254740991')).comments).toEqual([]);
      for (const page of [
        '0',
        '-1',
        '1.5',
        'no',
        '1e2',
        '9007199254740992',
        '1&page=2',
      ])
        await request(server).get(`/cip1694/history?page=${page}`).expect(400);
    } finally {
      await app.close();
    }
  });
});
