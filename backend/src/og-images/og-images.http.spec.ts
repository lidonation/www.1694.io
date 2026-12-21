import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'node:stream';
import request from 'supertest';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { OgImageRecord } from './og-images.contract';
import { OgImagesController } from './og-images.controller';
import { OgImagesService } from './og-images.service';

const HASH = 'a'.repeat(64);
const OLD = 'b'.repeat(64);
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

let rows: Map<string, OgImageRecord>;
let missingBytes: boolean;
let app: INestApplication;
const api = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

beforeEach(async () => {
  rows = new Map([
    [
      'dummy/obj#1',
      {
        type: 'dummy',
        id: 'obj#1',
        hash: HASH,
        renderedAt: '2026-12-21T00:00:00.000Z',
        size: PNG.length,
      },
    ],
  ]);
  missingBytes = false;
  const images: Pick<OgImagesService, 'served' | 'latest' | 'open'> = {
    served: (type) => type === 'dummy',
    latest: (type, id) => Promise.resolve(rows.get(`${type}/${id}`) ?? null),
    open: () => Promise.resolve(missingBytes ? null : Readable.from([PNG])),
  };
  const module = await Test.createTestingModule({
    controllers: [OgImagesController],
    providers: [{ provide: OgImagesService, useValue: images }],
  }).compile();
  app = module.createNestApplication();
  await app.init();
});

afterEach(() => app.close());

const immutable = 'public, max-age=31536000, immutable';
const shortCache = 'public, max-age=300, stale-while-revalidate=86400';

test('a stored hash is served immutable with its hash as ETag', async () => {
  const res = await api().get(`/og/dummy/obj%231/${HASH}.png`).expect(200);
  expect(res.headers['cache-control']).toBe(immutable);
  expect(res.headers['etag']).toBe(`"${HASH}"`);
  expect(res.headers['content-type']).toBe('image/png');
  expect(Buffer.from(res.body as Buffer)).toEqual(PNG);
});

test('a matching If-None-Match answers 304', async () => {
  await api()
    .get(`/og/dummy/obj%231/${HASH}.png`)
    .set('If-None-Match', `"${HASH}"`)
    .expect(304);
  for (const header of [`W/"${HASH}"`, `"${OLD}", "${HASH}"`, '*'])
    await api()
      .get(`/og/dummy/obj%231/${HASH}.png`)
      .set('If-None-Match', header)
      .expect(304);
  await api()
    .get(`/og/dummy/obj%231/${HASH}.png`)
    .set('If-None-Match', `"${OLD}"`)
    .expect(200);
});

test('a stale hash redirects to the latest hash with a short cache', async () => {
  const res = await api().get(`/og/dummy/obj%231/${OLD}.png`).expect(302);
  expect(res.headers['location']).toBe(`/og/dummy/obj%231/${HASH}.png`);
  expect(res.headers['cache-control']).toBe(shortCache);
});

test('an object with no render redirects to the branded fallback', async () => {
  const res = await api().get(`/og/dummy/other/${HASH}.png`).expect(302);
  expect(res.headers['location']).toBe('/og/1694-default.png');
  expect(res.headers['cache-control']).toBe(shortCache);
});

test('bytes missing from storage fall back instead of erroring', async () => {
  missingBytes = true;
  const res = await api().get(`/og/dummy/obj%231/${HASH}.png`).expect(302);
  expect(res.headers['location']).toBe('/og/1694-default.png');
});

test('types off the allow-list and malformed paths are 404', async () => {
  await api().get(`/og/secret/obj/${HASH}.png`).expect(404);
  await api().get('/og/dummy/obj%231/not-a-hash.png').expect(404);
  await api().get(`/og/dummy/obj%231/${HASH}.jpg`).expect(404);
  await api().get('/og/secret/obj').expect(404);
});

test('the read endpoint returns the latest hash and path for metadata', async () => {
  const res = await api().get('/og/dummy/obj%231').expect(200);
  expect(res.body).toMatchObject({
    hash: HASH,
    path: `/og/dummy/obj%231/${HASH}.png`,
  });
  await api().get('/og/dummy/none').expect(404);
});
