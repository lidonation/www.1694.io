import { NextRequest } from 'next/server';
import { expect, test } from 'vitest';
import proxy from '@/proxy';

test.each(['/manifest.webmanifest', '/favicon.ico', '/icons/1694-192.png'])(
  'serves metadata asset %s without a language-selection document',
  (path) => {
    const response = proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('content-type') ?? '').not.toContain(
      'text/html',
    );
  },
);

test('bare page addresses still show the private language chooser', async () => {
  const response = proxy(new NextRequest('https://1694.io/'));
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.text()).toContain('href="/en/"');
});
