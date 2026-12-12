import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useWideLayout } from '@/hooks/useWideLayout';

afterEach(() => {
  document.documentElement.style.removeProperty('--breakpoint-wide');
  vi.unstubAllGlobals();
});

test('uses the emitted rem breakpoint and follows media changes with subscription cleanup', () => {
  document.documentElement.style.setProperty('--breakpoint-wide', '96rem');
  let notify: () => void;
  const media = {
    matches: false,
    addEventListener: vi.fn((_event: string, handler: () => void) => {
      notify = handler;
    }),
    removeEventListener: vi.fn(),
  };
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal('matchMedia', matchMedia);
  const { result, unmount } = renderHook(useWideLayout);
  expect(matchMedia).toHaveBeenCalledWith('(min-width: 96rem)');
  expect(result.current).toBe(false);
  act(() => {
    media.matches = true;
    notify();
  });
  expect(result.current).toBe(true);
  unmount();
  expect(media.removeEventListener).toHaveBeenCalledWith('change', notify);
});
