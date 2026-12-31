import { expect, test } from 'vitest';
import {
  type ApiSpec,
  readerSpec,
  requestsLeft,
  requestUrl,
  TRY_IT,
} from '@/components/apiDocs/spec';

const base = 'https://preview-api.1694.io';
const id = { name: 'id', in: 'path', required: true } as const;
const status = { name: 'status', in: 'query' } as const;
const q = { name: 'q', in: 'query' } as const;

test('every endpoint of the document can be tried, a new one too', () => {
  const spec: ApiSpec = {
    openapi: '3.1.0',
    info: { title: 'API', description: 'General text' },
    servers: [{ url: '/' }],
    paths: {
      '/v1/actions/{id}': {
        get: {
          summary: 'Get one',
          parameters: [id],
          responses: {
            200: { description: 'OK', content: 'fields' } as object,
            429: { description: 'Too many', content: 'fields' } as object,
          },
        },
      },
      '/v1/new': { get: { summary: 'Brand new' } },
    },
  };
  const shown = readerSpec(spec, base);
  expect(shown.servers).toEqual([{ url: base }]);
  expect(shown.info).toEqual({ title: 'API', description: '' });
  expect(shown.paths['/v1/actions/{id}'].get).toEqual({
    summary: 'Get one',
    parameters: [id],
    responses: {
      200: { description: 'OK', content: 'fields' },
      429: { description: 'Too many' },
    },
    [TRY_IT]: { path: '/v1/actions/{id}', parameters: [id] },
  });
  expect(shown.paths['/v1/new'].get?.[TRY_IT]).toEqual({
    path: '/v1/new',
    parameters: [],
  });
});

test('the address has what was filled in, encoded, and nothing else', () => {
  const target = { path: '/v1/actions/{id}', parameters: [id, status, q] };
  expect(requestUrl(base, target, { id: ' ab#1 ', q: 'a & b' })).toBe(
    `${base}/v1/actions/ab%231?q=a+%26+b`,
  );
  expect(requestUrl(base, { path: '/v1', parameters: [status] }, {})).toBe(
    `${base}/v1`,
  );
});

test('an ID may be pasted as the document writes it, with `%23` for `#`', () => {
  const target = { path: '/v1/actions/{id}', parameters: [id] };
  expect(requestUrl(base, target, { id: 'ab%231' })).toBe(
    requestUrl(base, target, { id: 'ab#1' }),
  );
});

test('what is left is the smallest window', () => {
  expect(requestsLeft('"burst";r=19;t=10, "day";r=7;t=600')).toBe(7);
  expect(requestsLeft('"burst";r=0;t=7')).toBe(0);
  expect(requestsLeft(null)).toBeNull();
});
