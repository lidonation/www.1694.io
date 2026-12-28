import { afterEach, expect, test, vi } from 'vitest';
import {
  escapeHtml,
  minimalStatusPage,
  renderLoopbackStatus,
} from '@/lib/loopbackStatus';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('escapes every character that can leave an HTML text node or attribute', () => {
  expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
    '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;',
  );
});

test('renders a fixed local path with the caller status and no forwarded identity', async () => {
  vi.stubEnv('PORT', '18011');
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response('<main>Shell</main>'));
  vi.stubGlobal('fetch', fetchMock);
  const response = await renderLoopbackStatus(
    '/de/governance-action-status',
    { status: '503' },
    503,
    { 'Retry-After': '30' },
  );
  expect(response?.status).toBe(503);
  expect(response?.headers.get('retry-after')).toBe('30');
  expect(await response?.text()).toBe('<main>Shell</main>');
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe(
    'http://127.0.0.1:18011/de/governance-action-status?status=503',
  );
  expect(init).toMatchObject({
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'text/html' },
  });
});

test.each(['0', '65536', 'x', '80;evil'])(
  'refuses an invalid PORT %s without a request',
  async (port) => {
    vi.stubEnv('PORT', port);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await renderLoopbackStatus('/en/x', {}, 404, {})).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

test('a failed or rejected local render lets the caller fall back', async () => {
  vi.stubEnv('PORT', '18012');
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 500 }))
      .mockRejectedValueOnce(new Error('down')),
  );
  expect(await renderLoopbackStatus('/en/x', {}, 404, {})).toBeNull();
  expect(await renderLoopbackStatus('/en/x', {}, 404, {})).toBeNull();
});

test('the minimal page keeps the status, is kept out of search and escapes its text', async () => {
  const response = minimalStatusPage(
    { locale: 'de', title: '<Weg> & fort', href: '/de/a"b', label: "Zu 'A'" },
    404,
    { 'Cache-Control': 'private, no-store' },
  );
  expect(response.status).toBe(404);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const page = new DOMParser().parseFromString(
    await response.text(),
    'text/html',
  );
  expect(page.documentElement.lang).toBe('de');
  expect(page.title).toBe('<Weg> & fort | 1694.io');
  expect(page.querySelector('meta[name=robots]')?.getAttribute('content')).toBe(
    'noindex, follow',
  );
  expect(page.querySelector('h1')?.textContent).toBe('<Weg> & fort');
  const link = page.querySelector('a');
  expect(link?.getAttribute('href')).toBe('/de/a"b');
  expect(link?.textContent).toBe("Zu 'A'");
});
