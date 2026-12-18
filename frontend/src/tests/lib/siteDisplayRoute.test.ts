import { GET } from '@/app/api/site-display/route';
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('the frontend only fetches the fixed projection, coalesces reads, and removes expired notices', async () => {
  vi.stubEnv('CMS_SITE_DISPLAY_ORIGIN', 'http://example.test:3000');
  const read = vi.fn().mockResolvedValue(
    Response.json({
      footerLinks: {
        cardano: 'https://cardano.org/about',
        other: 'https://example.test/private',
      },
      notice: {
        language: 'de',
        message: 'Expired',
        link: null,
        endsAt: '2020-01-01T00:00:00.000Z',
      },
      private: 'do not proxy',
    }),
  );
  vi.stubGlobal('fetch', read);
  const request = new Request(
    'https://1694.io/api/site-display?locale=de&draft=true',
  );
  const responses = await Promise.all([GET(request), GET(request)]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(String(read.mock.calls[0][0])).toBe(
    'http://example.test:3000/site-display?locale=de',
  );
  for (const response of responses) {
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      notice: null,
      footerLinks: { cardano: 'https://cardano.org/about' },
    });
  }
});

test('the frontend keeps built-in defaults when Payload is absent or unavailable', async () => {
  const request = new Request('https://1694.io/api/site-display?locale=ja');
  vi.stubEnv('CMS_SITE_DISPLAY_ORIGIN', '');
  const read = vi.fn().mockRejectedValue(new Error('timeout'));
  vi.stubGlobal('fetch', read);
  expect(await (await GET(request)).json()).toEqual({
    notice: null,
    footerLinks: {},
  });
  expect(read).not.toHaveBeenCalled();
  vi.stubEnv('CMS_SITE_DISPLAY_ORIGIN', 'http://example.test:3000');
  expect(await (await GET(request)).json()).toEqual({
    notice: null,
    footerLinks: {},
  });
  expect(read).toHaveBeenCalledTimes(1);
});

test('rejects unapproved HTTPS overrides without losing approved links', async () => {
  vi.stubEnv('CMS_SITE_DISPLAY_ORIGIN', 'http://example.test:3000');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        notice: null,
        footerLinks: {
          support: 'https://other.example/help',
          sourceCode: 'https://gitlab.2lovelaces.io/unrelated/project',
          cardano: 'https://cardano.org/about',
        },
      }),
    ),
  );
  const response = await GET(
    new Request('https://1694.io/api/site-display?locale=sw'),
  );
  expect(await response.json()).toEqual({
    notice: null,
    footerLinks: { cardano: 'https://cardano.org/about' },
  });
});
