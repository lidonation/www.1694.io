import { NextRequest } from 'next/server';
import { expect, test, vi } from 'vitest';
import proxy from '@/proxy';

test.each(['/manifest.webmanifest', '/favicon.ico', '/icons/1694-192.png'])(
  'serves metadata asset %s without a language-selection document',
  async (path) => {
    const response = await proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('content-type') ?? '').not.toContain(
      'text/html',
    );
  },
);

test('bare page addresses still show the private language chooser', async () => {
  const response = await proxy(new NextRequest('https://1694.io/'));
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.text()).toContain('href="/en/"');
});

test.each([
  ['/en/dreps/drep_always_abstain/votes', '/en/dreps/drep_always_abstain'],
  ['/de/dreps/drep_always_abstain/notes/', '/de/dreps/drep_always_abstain'],
  [
    '/ja/dreps/drep_always_no_confidence/notes?page=2',
    '/ja/dreps/drep_always_no_confidence',
  ],
])(
  'the Votes or Notes address of an automatic option (%s) redirects to its Profile tab',
  async (path, target) => {
    const response = await proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://1694.io${target}`);
  },
);

test.each([
  '/en/dreps/drep_always_abstain',
  '/en/dreps/drep_always_abstain/timeline',
  '/en/dreps/drep_always_abstain/delegators',
  '/en/dreps/notes',
  '/en/dreps/list',
])('%s is not redirected and needs no lookup', async (path) => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const response = await proxy(new NextRequest(`https://1694.io${path}`));
  expect(response.status).toBe(200);
  expect(response.headers.get('location')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

const drep = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
async function profileRequest(
  upstream: () => Response | Promise<Response>,
  path = `/en/dreps/${drep}`,
  headers: Record<string, string> = {},
) {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example/api');
  vi.resetModules();
  const fetchMock = vi.fn(upstream);
  vi.stubGlobal('fetch', fetchMock);
  const { default: fresh } = await import('@/proxy');
  const response = await fresh(
    new NextRequest(`https://1694.io${path}`, { headers }),
  );
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  return { response, fetchMock };
}

test.each(['', '/timeline', '/votes', '/delegators', '/notes'])(
  'a direct request for an unknown DRep%s is served by the route that answers 404',
  async (tab) => {
    const { response } = await profileRequest(
      () => new Response('{}', { status: 404 }),
      `/de/dreps/${drep}${tab}?page=2`,
    );
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      `https://1694.io/unknown-drep/de/${drep}?page=2`,
    );
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  },
);

test('a known DRep and a failed lookup both pass through with 200', async () => {
  for (const upstream of [
    () => Response.json({ view: drep }),
    () => new Response('{}', { status: 503 }),
    () => Promise.reject(new TypeError('network')),
  ]) {
    const { response } = await profileRequest(upstream);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  }
});

test('in-app navigation and unrelated profile-like addresses are not looked up', async () => {
  for (const [path, headers] of [
    [`/en/dreps/${drep}`, { rsc: '1' }],
    [`/en/dreps/${drep}/unknown-tab`, {}],
    ['/en/dreps/workflow/profile/new', {}],
    [`/en/voters/${drep}`, {}],
  ] as const) {
    const { fetchMock } = await profileRequest(
      () => new Response('{}', { status: 404 }),
      path,
      headers,
    );
    expect(fetchMock, path).not.toHaveBeenCalled();
  }
});

test('the lookup before the page is short, and a HEAD request gets the same answer', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example/api');
  vi.resetModules();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Response('{}', { status: 404 })),
  );
  const { default: fresh } = await import('@/proxy');
  const response = await fresh(
    new NextRequest(`https://1694.io/en/dreps/${drep}`, { method: 'HEAD' }),
  );
  expect(response.headers.get('x-middleware-rewrite')).toContain(
    '/unknown-drep/en/',
  );
  expect(timeout).toHaveBeenCalledWith(2000);
  timeout.mockRestore();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
