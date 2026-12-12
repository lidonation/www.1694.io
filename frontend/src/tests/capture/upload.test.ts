// @vitest-environment node
import { expect, test } from 'vitest';
import { client, syncScreenshots } from '../../../scripts/weblate/upload.mjs';

type FakeInit = { method?: string; body?: unknown };
type RemoteImage = {
  id: number;
  translation: string;
  name: string;
  units: string[];
};

test('creates, links, replaces by name and removes obsolete links without duplicates', async () => {
  const state = { images: [] as RemoteImage[], writes: [] as string[] };
  const request = async (path: string, init: FakeInit = {}) => {
    const method = init.method || 'GET';
    if (method !== 'GET') state.writes.push(`${method} ${path}`);
    if (path === 'translations/site/interface/en/units/?page_size=1000')
      return {
        results: [
          { id: 11, context: 'preferences.title' },
          { id: 12, context: 'preferences.done' },
        ],
        next: null,
      };
    if (path === 'components/site/interface/screenshots/?page_size=1000')
      return { results: state.images, next: null };
    if (path === 'screenshots/' && method === 'POST') {
      expect((init.body as FormData).get('project_slug')).toBe('site');
      expect((init.body as FormData).get('component_slug')).toBe('interface');
      expect((init.body as FormData).get('language_code')).toBe('en');
      const image = {
        id: 7,
        translation: 'https://weblate.test/api/translations/site/interface/en/',
        name: String((init.body as FormData).get('name')),
        units: [],
      };
      state.images.push(image);
      return image;
    }
    const match = path.match(/^units\/(\d+)\/screenshots\/(\d+\/)?$/);
    if (match) {
      const unit = Number(match[1]);
      if (method === 'POST')
        state.images[0].units.push(`https://weblate.test/api/units/${unit}/`);
      if (method === 'DELETE')
        state.images[0].units = state.images[0].units.filter(
          (u: string) => !u.endsWith(`/${unit}/`),
        );
      return {};
    }
    if (path === 'screenshots/7/file/' && method === 'POST')
      return { result: true };
    throw new Error(`unexpected ${method} ${path}`);
  };
  const options = {
    request,
    translation: 'translations/site/interface/en/',
    readImage: async () => new Uint8Array([137, 80, 78, 71]),
    baseUrl: 'https://weblate.test/api/',
  };
  const screenshot = {
    name: '1694-en-preferences-375',
    file: 'p.png',
    width: 375,
    keys: ['preferences.title'],
  };
  await syncScreenshots([screenshot], options);
  await syncScreenshots(
    [{ ...screenshot, keys: ['preferences.done'] }],
    options,
  );
  expect(state.images).toHaveLength(1);
  expect(state.images[0].units).toEqual(['https://weblate.test/api/units/12/']);
  expect(state.writes).toContain('POST screenshots/7/file/');
  expect(state.writes).toContain('DELETE units/11/screenshots/7/');
});
test('preflights missing keys and duplicate names before any write', async () => {
  let writes = 0;
  const request = async (path: string, init: FakeInit = {}) => {
    if (init.method) writes++;
    return {
      results: path.endsWith('units/?page_size=1000')
        ? []
        : [
            { id: 1, name: 'x' },
            { id: 2, name: 'x' },
          ],
      next: null,
    };
  };
  await expect(
    syncScreenshots(
      [{ name: 'x', file: 'p.png', width: 375, keys: ['missing.key'] }],
      {
        request,
        translation: 't/',
        readImage: async () => new Uint8Array(),
        baseUrl: 'https://weblate.test/api/',
      },
    ),
  ).rejects.toThrow();
  expect(writes).toBe(0);
});

test('pagination stays on the authorized API and authorization failure cannot mutate', async () => {
  let writes = 0;
  const screenshot = {
    name: '1694-en-x-375',
    file: 'p.png',
    width: 375,
    keys: ['preferences.title'],
  };
  const options = {
    baseUrl: 'https://weblate.test/api/',
    translation: 'translations/site/interface/en/',
    readImage: async () => new Uint8Array(),
  };
  await expect(
    syncScreenshots([screenshot], {
      ...options,
      request: async (_path: string, init: FakeInit = {}) => {
        if (init.method) writes++;
        return { results: [], next: 'https://evil.test/api/units/' };
      },
    }),
  ).rejects.toThrow('unsafe');
  await expect(
    syncScreenshots([screenshot], {
      ...options,
      request: async (_path: string, init: FakeInit = {}) => {
        if (init.method) writes++;
        throw new Error('Weblate GET returned 403');
      },
    }),
  ).rejects.toThrow('403');
  expect(writes).toBe(0);
});

test('same name in another translation is not replaced or linked', async () => {
  let created = false;
  const request = async (path: string, init: FakeInit = {}) => {
    if (path.endsWith('units/?page_size=1000'))
      return {
        results: [{ id: 11, context: 'preferences.title' }],
        next: null,
      };
    if (path === 'components/site/interface/screenshots/?page_size=1000')
      return {
        results: [
          {
            id: 2,
            name: '1694-en-x-375',
            translation:
              'https://weblate.test/api/translations/site/interface/de/',
            units: [],
          },
        ],
        next: null,
      };
    if (path === 'screenshots/') {
      created = true;
      return { url: 'https://weblate.test/api/screenshots/9/' };
    }
    expect(path).toBe('units/11/screenshots/');
    expect((init.body as { screenshot_id: number }).screenshot_id).toBe(9);
    return {};
  };
  await syncScreenshots(
    [
      {
        name: '1694-en-x-375',
        file: 'p.png',
        width: 375,
        keys: ['preferences.title'],
      },
    ],
    {
      request,
      baseUrl: 'https://weblate.test/api/',
      translation: 'translations/site/interface/en/',
      readImage: async () => new Uint8Array(),
    },
  );
  expect(created).toBe(true);
});

test('a throttled request waits for the Weblate window and retries once allowed', async () => {
  const waits: number[] = [];
  const calls: string[] = [];
  const responses = [
    new Response(null, { status: 429, headers: { 'Retry-After': '120' } }),
    Response.json({ id: 7 }),
  ];
  const request = client('https://weblate.test/api/', 'secret', {
    fetch: async (url: URL, init: RequestInit) => {
      calls.push(`${init.method} ${url.href} ${init.body}`);
      return responses.shift()!;
    },
    wait: async (ms: number) => {
      waits.push(ms);
    },
  });
  await expect(
    request('units/11/screenshots/', {
      method: 'POST',
      body: { screenshot_id: 7 },
    }),
  ).resolves.toEqual({ id: 7 });
  expect(waits).toEqual([120000]);
  expect(calls).toEqual([
    'POST https://weblate.test/api/units/11/screenshots/ {"screenshot_id":7}',
    'POST https://weblate.test/api/units/11/screenshots/ {"screenshot_id":7}',
  ]);
});

test('throttling past the wait budget fails without leaking the token', async () => {
  const request = client('https://weblate.test/api/', 'secret', {
    fetch: async () =>
      new Response(null, {
        status: 429,
        headers: { 'X-RateLimit-Reset': '3000' },
      }),
    wait: async () => {},
    maxWaitMs: 5000 * 1000,
  });
  const error = await request('units/?page_size=1000').catch((e: Error) => e);
  expect(String(error)).toContain('still rate limited');
  expect(String(error)).not.toContain('secret');
});
