import { renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import {
  getShowAdaHandles,
  useShowAdaHandles,
} from '@/hooks/useShowAdaHandles';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { isExplicitHandleQuery } from '@/lib/handleSearch';
import { DOCUMENT_PUBLIC_ENV_GLOBAL, documentPublicEnv } from '@/lib/publicEnv';

vi.mock('@/lib/preferences/store', () => ({
  canShowAdaHandles: () => true,
  subscribePreferences: () => () => {},
}));

afterEach(() => {
  vi.unstubAllEnvs();
  delete window[DOCUMENT_PUBLIC_ENV_GLOBAL];
});

test.each([
  ['true', true],
  ['false', false],
  ['', false],
  ['TRUE', false],
  ['1', false],
])('NEXT_PUBLIC_ADA_HANDLE_ENABLED=%j turns handles on: %s', (value, on) => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', value);
  expect(adaHandlesEnabled()).toBe(on);
  expect(getShowAdaHandles()).toBe(on);
  expect(renderHook(() => useShowAdaHandles()).result.current).toBe(on);
  expect(isExplicitHandleQuery('$hopper')).toBe(on);
});

test('the browser follows the switch served in the document, not its bundle', () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'true');
  expect(documentPublicEnv()).toMatchObject({ adaHandles: 'true' });
  window[DOCUMENT_PUBLIC_ENV_GLOBAL] = { apiBase: 'https://api.test' };
  expect(adaHandlesEnabled()).toBe(false);
  window[DOCUMENT_PUBLIC_ENV_GLOBAL] = { adaHandles: 'true' };
  expect(adaHandlesEnabled()).toBe(true);
});
