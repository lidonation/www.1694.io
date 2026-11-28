import { blake2bHex } from 'blakejs';
import { afterEach, expect, it, vi } from 'vitest';
import { downloadJson } from '@/lib/jsonutils';

afterEach(() => vi.restoreAllMocks());

it('downloads the exact compact bytes the anchor hash is computed over', () => {
  const json = {
    '@context': { body: 'https://example.org/body' },
    hashAlgorithm: 'blake2b-256',
    body: { givenName: 'Ada', bio: 'Café ✓' },
  };
  let href = '';
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    href = this.href;
  });

  downloadJson(json, 'metadata');

  const prefix = 'data:text/jsonld;charset=utf-8,';
  expect(href.startsWith(prefix)).toBe(true);
  const hosted = decodeURIComponent(href.slice(prefix.length));
  expect(hosted).toBe(JSON.stringify(json));
  expect(blake2bHex(hosted, undefined, 32)).toBe(
    blake2bHex(JSON.stringify(json), undefined, 32),
  );
});
