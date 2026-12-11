import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, renderHook, cleanup } from '@testing-library/react';
import { initializeTheme } from '@/lib/theme/bootstrap';
import { useTheme } from '@/hooks/useTheme';

let dark = false;
let change: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  dark = false;
  document.head.innerHTML = '<meta name="color-scheme" content="light dark">';
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, listener: () => void) => {
        change = listener;
      },
      removeEventListener: () => {
        change = undefined;
      },
    })),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  const reset = renderHook(useTheme);
  act(() => reset.result.current.setTheme('system'));
  cleanup();
});

function bootstrap() {
  initializeTheme();
}

test.each([
  [null, false, 'light'],
  [null, true, 'dark'],
  ['{"v":1,"theme":"dark"}', false, 'dark'],
  ['{"v":1,"theme":"light"}', true, 'light'],
  ['{"v":2,"theme":"light"}', true, 'dark'],
  ['{"v":1,"theme":"unknown"}', true, 'dark'],
  ['{broken', true, 'dark'],
  ['null', true, 'dark'],
])(
  'bootstrap resolves %s before React mounts',
  (stored, systemDark, expected) => {
    dark = systemDark;
    if (stored) localStorage.setItem('1694.preferences', stored);
    bootstrap();
    expect(document.documentElement.dataset.theme).toBe(expected);
    expect(document.documentElement.style.colorScheme).toBe(expected);
  },
);

test('blocked storage reads still resolve OS dark without a cookie', () => {
  dark = true;
  const cookie = vi.spyOn(Document.prototype, 'cookie', 'set');
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  bootstrap();
  expect(document.documentElement.dataset.theme).toBe('dark');
  const { result } = renderHook(useTheme);
  expect(result.current.theme).toBe('system');
  expect(result.current.isSaved).toBe(false);
  expect(cookie).not.toHaveBeenCalled();
});

test('default System follows OS changes; a shared explicit choice stays pinned', () => {
  const first = renderHook(useTheme);
  const second = renderHook(useTheme);
  expect(first.result.current.theme).toBe('system');
  act(() => {
    dark = true;
    change?.();
  });
  expect(first.result.current.resolvedTheme).toBe('dark');
  act(() => first.result.current.setTheme('light'));
  expect(second.result.current.theme).toBe('light');
  expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute(
    'content',
    'light',
  );
  expect(localStorage.getItem('1694.preferences')).toBe(
    '{"v":1,"theme":"light"}',
  );
  act(() => {
    dark = false;
    change?.();
    dark = true;
    change?.();
  });
  expect(document.documentElement.dataset.theme).toBe('light');
});

test('stored choice wins; System removes only theme, preserving sibling preferences', () => {
  localStorage.setItem(
    '1694.preferences',
    '{"v":1,"theme":"dark","explorer":"cexplorer"}',
  );
  const { result } = renderHook(useTheme);
  expect(result.current.theme).toBe('dark');
  act(() => result.current.setTheme('system'));
  expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute(
    'content',
    'light dark',
  );
  expect(JSON.parse(localStorage.getItem('1694.preferences')!)).toEqual({
    v: 1,
    explorer: 'cexplorer',
  });
  localStorage.setItem('1694.preferences', '{"v":1,"theme":"dark"}');
  act(() => result.current.setTheme('system'));
  expect(localStorage.getItem('1694.preferences')).toBeNull();
});

test('blocked writes keep the choice for the tab across remount and retry later', () => {
  const cookie = vi.spyOn(Document.prototype, 'cookie', 'set');
  const writes = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('quota');
    });
  const first = renderHook(useTheme);
  act(() => first.result.current.setTheme('dark'));
  expect(first.result.current.isSaved).toBe(false);
  expect(document.documentElement.dataset.theme).toBe('dark');
  first.unmount();
  const second = renderHook(useTheme);
  expect(second.result.current.theme).toBe('dark');
  writes.mockRestore();
  act(() => second.result.current.retry());
  expect(second.result.current.isSaved).toBe(true);
  expect(JSON.parse(localStorage.getItem('1694.preferences')!)).toEqual({
    v: 1,
    theme: 'dark',
  });
  expect(cookie).not.toHaveBeenCalled();
});

test('other tabs update the theme; unrelated storage events do not', () => {
  const { result } = renderHook(useTheme);
  localStorage.setItem('1694.preferences', '{"v":1,"theme":"dark"}');
  act(() =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: '1694.preferences',
        newValue: '{"v":1,"theme":"dark"}',
        storageArea: localStorage,
      }),
    ),
  );
  expect(result.current.theme).toBe('dark');
  act(() =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'unrelated',
        newValue: 'light',
        storageArea: localStorage,
      }),
    ),
  );
  expect(result.current.theme).toBe('dark');
  localStorage.clear();
  act(() =>
    window.dispatchEvent(
      new StorageEvent('storage', { key: null, storageArea: localStorage }),
    ),
  );
  expect(result.current.theme).toBe('system');
});

test('a delayed storage event cannot replace a newer local choice', () => {
  const { result } = renderHook(useTheme);
  // Another tab wrote Dark, but its queued event arrives after our Light write.
  localStorage.setItem('1694.preferences', '{"v":1,"theme":"dark"}');
  act(() => result.current.setTheme('light'));
  act(() =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: '1694.preferences',
        newValue: '{"v":1,"theme":"dark"}',
        storageArea: localStorage,
      }),
    ),
  );
  expect(result.current.theme).toBe('light');
  expect(result.current.isSaved).toBe(true);
  expect(document.documentElement.dataset.theme).toBe('light');
});

test('a delayed clear event reads preferences written after the clear', () => {
  const { result } = renderHook(useTheme);
  act(() => result.current.setTheme('dark'));
  act(() =>
    window.dispatchEvent(
      new StorageEvent('storage', { key: null, storageArea: localStorage }),
    ),
  );
  expect(result.current.theme).toBe('dark');
});
