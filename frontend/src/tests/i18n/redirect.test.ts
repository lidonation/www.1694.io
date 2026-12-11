import { describe, expect, test, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { NextRequest } from 'next/server';
import proxy from '@/proxy';
import { localeRedirectScript } from '@/i18n/redirect';

function visit(
  path: string,
  stored: string | null,
  language: string,
  blocked = false,
) {
  const replace = vi.fn();
  const getItem = vi.fn(() => {
    if (blocked) throw new Error('Storage denied');
    return stored;
  });
  const browser = {
    location: { href: `https://1694.test${path}`, replace },
    navigator: { language },
    localStorage: { getItem },
  };
  runInNewContext(localeRedirectScript, { window: browser, URL });
  return { replace, getItem };
}

describe('unprefixed language selection', () => {
  test.each([
    [
      '/dreps?tab=votes#recent',
      '{"v":1,"language":"sw"}',
      'de-DE',
      '/sw/dreps?tab=votes#recent',
    ],
    ['/dreps', null, 'de-DE', '/de/dreps'],
    ['/', null, 'ja-JP', '/ja/'],
    ['/dreps', null, 'fr-FR', '/en/dreps'],
    ['/xx/dreps', null, 'fr', '/en/xx/dreps'],
    ['/enough', null, 'en', '/en/enough'],
    ['/dreps', '{"v":2,"language":"sw"}', 'vi-VN', '/vi/dreps'],
    ['/dreps', '{"v":1,"language":"fr"}', 'zh-CN', '/zh/dreps'],
    ['/dreps', 'not json', 'en', '/en/dreps'],
    ['/dreps', '{"v":1,"language":"en"}', 'de', '/en/dreps'],
  ])(
    'selects %s using stored choice, browser default, then English',
    (path, stored, language, expected) => {
      expect(
        visit(path, stored, language).replace,
      ).toHaveBeenCalledExactlyOnceWith(`https://1694.test${expected}`);
    },
  );
  test('storage denial still follows the browser language', () => {
    expect(visit('/dreps', null, 'sw-KE', true).replace).toHaveBeenCalledWith(
      'https://1694.test/sw/dreps',
    );
  });
  test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
    'an explicit %s path never reads storage or redirects',
    (locale) => {
      const { replace, getItem } = visit(
        `/${locale}/dreps?x=1#votes`,
        '{"v":1,"language":"de"}',
        'ja',
      );
      expect(replace).not.toHaveBeenCalled();
      expect(getItem).not.toHaveBeenCalled();
    },
  );
});

describe('locale proxy', () => {
  test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
    'serves /%s without a language cookie',
    async (locale) => {
      const response = await proxy(
        new NextRequest(`https://1694.test/${locale}/dreps?x=1`, {
          headers: { cookie: 'NEXT_LOCALE=de', 'accept-language': 'de-DE' },
        }),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(
        response.headers.get('x-middleware-request-x-next-intl-locale'),
      ).toBe(locale);
    },
  );
  test('unprefixed routes get a noncached browser redirect, with a safe no-JS link', async () => {
    const response = await proxy(
      new NextRequest('https://1694.test/dreps?search=%22%3Cscript%3E&x=1'),
    );
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('set-cookie')).toBeNull();
    const html = await response.text();
    expect(html).toContain(localeRedirectScript);
    expect(html).toContain('/en/dreps?search=%22%3Cscript%3E&amp;x=1');
    expect(html).not.toContain('<script>alert');
  });
  test.each([
    '/api',
    '/api/health',
    '/_next/static/chunk.js',
    '/static/font.woff2',
    '/favicon.ico',
    '/img/test.png',
  ])('does not localize %s', async (path) => {
    const response = await proxy(new NextRequest(`https://1694.test${path}`));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
