import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { TrackedProjectsController } from './tracked-projects.controller';
import { TrackedProjectsService } from './tracked-projects.service';

describe('the routes to find and compare treasury projects (#942)', () => {
  const projects = { compare: vi.fn(), list: vi.fn() };
  let app: INestApplication<Server>;
  const get = (path: string) =>
    request(app.getHttpServer()).get(`/treasury-projects${path}`);
  const compare = (...keys: string[]) =>
    get(
      `/compare?${keys.map((key) => `project=${encodeURIComponent(key)}`).join('&')}`,
    );

  beforeAll(async () => {
    const testing = await Test.createTestingModule({
      controllers: [TrackedProjectsController],
      providers: [{ provide: TrackedProjectsService, useValue: projects }],
    }).compile();
    app = testing.createNestApplication({ logger: false });
    await app.init();
  });
  beforeEach(() => {
    projects.compare.mockReset().mockResolvedValue({});
    projects.list.mockReset().mockResolvedValue({});
  });
  afterAll(() => app.close());

  it('takes up to four projects, with any sign in their IDs', async () => {
    const keys = [
      'a:EC-0006-25,EC-0007-25',
      'a:EC-0013(1,2,7)-25',
      'b:1',
      'b:2',
    ];
    const answer = await compare(...keys, keys[0]).expect(200);
    expect(projects.compare).toHaveBeenCalledWith(keys);
    expect(answer.headers['cache-control']).toBe('public, max-age=60');
    await compare('a:1').expect(200);
    expect(projects.compare).toHaveBeenLastCalledWith(['a:1']);
  });

  it('refuses five projects, or none, and says why', async () => {
    const five = await compare('a', 'b', 'c', 'd', 'e').expect(400);
    expect(JSON.stringify(five.body)).toContain(
      'You can compare up to four projects',
    );
    const none = await get('/compare').expect(400);
    expect(JSON.stringify(none.body)).toContain('Name one to four projects');
    expect(projects.compare).not.toHaveBeenCalled();
  });

  it('lists 50 to a page by newest approval, and refuses what it does not know', async () => {
    await get('').expect(200);
    expect(projects.list).toHaveBeenCalledWith({
      q: '',
      sort: 'approved',
      currency: 'ADA',
      page: 1,
      pageSize: 50,
    });
    for (const query of [
      'sort=best',
      'kind=x',
      'state=late',
      'page=0',
      'q=%00',
    ])
      await get(`?${query}`).expect(400);
  });
});
