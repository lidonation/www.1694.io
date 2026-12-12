import { render, cleanup } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LegacyCipRedirect } from '@/components/1694.io/LegacyCipRedirect';
import { legacyCipHref } from '@/lib/cip1694/legacyHref';

const replace = vi.hoisted(() => vi.fn());
vi.mock('@/navigation', () => ({ useRouter: () => ({ replace }) }));
afterEach(() => {
  cleanup();
  replace.mockClear();
  window.history.replaceState(null, '', '/en/');
});

test.each([
  'intro',
  'lifecycle',
  'summary',
  'motivation',
  'specifications',
  'dreps',
  'governance-actions',
  'rationale',
  'changelog',
  'path-to-active',
  'acknowledgments',
])('preserves the historic %s bookmark and query', (id) => {
  expect(legacyCipHref(`#${id}`, '?source=bookmark')).toBe(
    `/learn/cip-1694?source=bookmark#${id}`,
  );
});

test.each([
  '',
  '#',
  '#content',
  '#unknown',
  '#%E0%A4%A',
  '#https://evil.test',
  '#motivation/other',
])('leaves %s on home', (hash) => {
  expect(legacyCipHref(hash)).toBeNull();
});

test('redirects on mount and hash changes without adding a history entry', () => {
  window.history.replaceState(null, '', '/de/?source=bookmark#motivation');
  render(<LegacyCipRedirect />);
  expect(replace).toHaveBeenCalledWith(
    '/learn/cip-1694?source=bookmark#motivation',
  );
  replace.mockClear();
  window.history.replaceState(null, '', '/de/#content');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(replace).not.toHaveBeenCalled();
  window.history.replaceState(null, '', '/de/#summary');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(replace).toHaveBeenCalledWith('/learn/cip-1694#summary');
  cleanup();
  replace.mockClear();
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(replace).not.toHaveBeenCalled();
});
