import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';
import proxy from '@/proxy';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
const hash = 'ab'.repeat(32);
const id = canonicalGovernanceActionId(hash)!;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
test('permanent alias redirects keep locale, votes suffix and exact query state without a lookup', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const prefix of ['', '/en', '/ja'])
    for (const suffix of ['', '/votes', '/work']) {
      const response = await proxy(
        new NextRequest(
          `http://app.test${prefix}/cardano-governance-actions/${hash}%230${suffix}?q=A%26B&page=2&body=pools`,
        ),
      );
      expect(response.status).toBe(308);
      expect(response.headers.get('location')).toBe(
        `http://app.test${prefix}/cardano-governance-actions/${id}${suffix}?q=A%26B&page=2&body=pools`,
      );
    }
  expect(fetchMock).not.toHaveBeenCalled();
});
test('malformed paths are actual noindex 404s before any upstream read, including HEAD and bare', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const path of ['bad', `${hash}%2365536`, `${id}/nope`])
    for (const prefix of ['', '/en']) {
      // Rendering the shell may make one local read, but never a service read.
      fetchMock.mockRejectedValue(new Error('no local renderer in unit test'));
      const response = await proxy(
        new NextRequest(
          `http://app.test${prefix}/cardano-governance-actions/${path}`,
          { method: 'HEAD' },
        ),
      );
      expect(response.status).toBe(404);
      expect(response.headers.get('x-robots-tag')).toContain('noindex');
      expect(await response.text()).toBe('');
    }
  expect(
    fetchMock.mock.calls.every(([url]) =>
      String(url).startsWith('http://127.0.0.1:'),
    ),
  ).toBe(true);
});
test.each([404])(
  'upstream %s remains a distinct HTTP error with no credentials forwarded',
  async (status) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.test');
    const mock = vi.fn().mockImplementation((url: URL | string) => {
      if (String(url).startsWith('http://127.0.0.1:'))
        return Promise.resolve(
          new Response('<html><main><h1>Rendered error</h1></main></html>'),
        );
      return Promise.resolve(new Response('{}', { status }));
    });
    vi.stubGlobal('fetch', mock);
    const response = await proxy(
      new NextRequest(`http://app.test/de/cardano-governance-actions/${id}`, {
        headers: { cookie: 'secret=never-forward' },
      }),
    );
    expect(response.status).toBe(status);
    expect(await response.text()).toContain('Rendered error');
    expect(response.headers.get('retry-after')).toBeNull();
    expect(mock.mock.calls[0][1].headers).toEqual({
      Accept: 'application/json',
    });
  },
);
test('only the English list and action page are indexable, and prefetches do not fan out service reads', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const path of [
    '/en/cardano-governance-actions',
    `/en/cardano-governance-actions/${id}`,
    `/de/cardano-governance-actions/${id}`,
    `/en/cardano-governance-actions/${id}/votes`,
  ]) {
    const response = await proxy(
      new NextRequest(`http://app.test${path}`, { headers: { rsc: '1' } }),
    );
    expect(response.status).toBe(200);
    if (path.startsWith('/en/') && !path.endsWith('/votes'))
      expect(response.headers.get('x-robots-tag')).toBeNull();
    else expect(response.headers.get('x-robots-tag')).toContain('noindex');
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test('percent-encoded canonical spelling also redirects to one stable entity address', async () => {
  const response = await proxy(
    new NextRequest(
      `http://app.test/en/cardano-governance-actions/%67${id.slice(1)}`,
    ),
  );
  expect(response.status).toBe(308);
  expect(response.headers.get('location')).toBe(
    `http://app.test/en/cardano-governance-actions/${id}`,
  );
});

test('unknown typed text is escaped in the pre-hydration fallback and passed safely to the shell', async () => {
  const typed = '<img src=x onerror=alert(1)> & "typed"';
  const mock = vi.fn().mockRejectedValue(new Error('renderer unavailable'));
  vi.stubGlobal('fetch', mock);
  const response = await proxy(
    new NextRequest(
      `http://app.test/en/cardano-governance-actions/${encodeURIComponent(typed)}`,
    ),
  );
  expect(response.status).toBe(404);
  const html = await response.text();
  expect(html).toContain(
    '&lt;img src=x onerror=alert(1)&gt; &amp; &quot;typed&quot;',
  );
  expect(html).not.toContain('<img');
  expect(html).toContain('Governance action not found');
  expect(html).toContain('All governance actions');
  const renderUrl = new URL(String(mock.mock.calls[0][0]));
  expect(renderUrl.origin).toBe('http://127.0.0.1:3000');
  expect(renderUrl.pathname).toBe('/en/governance-action-status');
  expect(renderUrl.searchParams.get('id')).toBe(typed);
});
test.each([500, 502, 503, 504])(
  'an explicit upstream %s becomes a retryable 503 document response',
  async (status) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.test');
    const path = `/en/cardano-governance-actions/${id}/votes?q=A%26B`;
    const fetchMock = vi
      .fn()
      .mockImplementation((url) =>
        String(url).startsWith('http://api.test')
          ? Promise.resolve(new Response('{}', { status }))
          : Promise.reject(new Error('renderer unavailable')),
      );
    vi.stubGlobal('fetch', fetchMock);
    const response = await proxy(new NextRequest(`http://app.test${path}`));
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    const document = new DOMParser().parseFromString(
      await response.text(),
      'text/html',
    );
    expect(document.querySelector('h1')?.textContent).toBe(
      'We could not load this governance action',
    );
    expect(document.querySelector('a')?.getAttribute('href')).toBe(path);
    expect(
      new URL(String(fetchMock.mock.calls[1][0])).searchParams.get('status'),
    ).toBe('503');

    fetchMock.mockClear();
    const head = await proxy(
      new NextRequest(`http://app.test${path}`, { method: 'HEAD' }),
    );
    expect(head.status).toBe(503);
    expect(head.headers.get('retry-after')).toBe('30');
    expect(await head.text()).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  },
);

test.each([429, undefined])(
  'rate limits and unconfirmed failures (%s) let the page render',
  async (status) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.test');
    const mock = vi
      .fn()
      .mockImplementation((url) =>
        String(url).startsWith('http://api.test') && status !== undefined
          ? Promise.resolve(new Response('{}', { status }))
          : Promise.reject(
              new DOMException('Request timed out', 'TimeoutError'),
            ),
      );
    vi.stubGlobal('fetch', mock);
    const response = await proxy(
      new NextRequest(
        `http://app.test/en/cardano-governance-actions/${id}?q=A%26B`,
      ),
    );
    expect(response.status).not.toBe(503);
    expect(response.headers.get('retry-after')).toBeNull();
    // Only the pre-check read; no status page is rendered.
    expect(mock).toHaveBeenCalledTimes(1);
  },
);
test('a translated locale fallback keeps its catalogued heading and list link', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no renderer')));
  const german = (await import('../../../messages/de.json')).default
    .governanceActionStates;
  const response = await proxy(
    new NextRequest('http://app.test/de/cardano-governance-actions/nope'),
  );
  const html = await response.text();
  expect(response.status).toBe(404);
  expect(html).toContain('<html lang="de">');
  expect(html).toContain(`<h1>${german.notFound}</h1>`);
  expect(html).toContain(german.backToList);
  const states = (await import('../../../messages/de.json')).default
    .governanceActionStates;
  expect(html).toContain(`<p>${states.notFoundDescription}</p>`);
  expect(html).not.toContain('lang="en"');
});

test.each(['en', 'de', 'sw', 'vi', 'ja', 'zh'])(
  '%s minimal 404 response localizes the description and recovery text without a renderer',
  async (locale) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.test');
    const messages = (await import(`../../../messages/${locale}.json`)).default;
    for (const status of [404]) {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockImplementation((url) =>
            String(url).startsWith('http://api.test')
              ? Promise.resolve(new Response('{}', { status }))
              : Promise.reject(new Error('renderer unavailable')),
          ),
      );
      const response = await proxy(
        new NextRequest(
          `http://app.test/${locale}/cardano-governance-actions/${id}`,
        ),
      );
      expect(response.status).toBe(status);
      const html = await response.text();
      const document = new DOMParser().parseFromString(html, 'text/html');
      expect(document.documentElement.lang).toBe(locale);
      expect(document.querySelector('main > p')?.textContent).toBe(
        messages.governanceActionStates.notFoundDescription,
      );
      expect(document.querySelector('a')?.textContent).toBe(
        messages.governanceActionStates.backToList,
      );
      expect(document.querySelector('[lang="en"]')).toBe(
        locale === 'en' ? document.documentElement : null,
      );
    }
  },
);
