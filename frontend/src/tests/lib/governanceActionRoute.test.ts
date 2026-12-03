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
    for (const suffix of ['', '/votes']) {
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
  for (const path of ['bad', `${hash}%23256`, `${id}/nope`])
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
test.each([404, 503])(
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
    expect(response.headers.get('retry-after')).toBe(
      status === 503 ? '30' : null,
    );
    expect(mock.mock.calls[0][1].headers).toEqual({
      Accept: 'application/json',
    });
  },
);
test('valid canonical routes have noindex and prefetches do not fan out service reads', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const path of [
    '/en/cardano-governance-actions',
    `/en/cardano-governance-actions/${id}/votes`,
  ]) {
    const response = await proxy(
      new NextRequest(`http://app.test${path}`, { headers: { rsc: '1' } }),
    );
    expect(response.status).toBe(200);
    if (path === '/en/cardano-governance-actions')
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
