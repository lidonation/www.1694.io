import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useShellLanguage } from '@/hooks/useShellLanguage';
import { usePreferences } from '@/hooks/usePreferences';
import axiosInstance from '@/services/axiosInstance';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@/navigation', () => ({
  usePathname: () => '/dreps/list',
  useRouter: () => ({ replace: navigate }),
}));
beforeEach(() => {
  localStorage.clear();
  navigate.mockClear();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  window.history.replaceState(null, '', '/de/dreps/list?search=ada#votes');
});
afterEach(() => vi.restoreAllMocks());

test('header language writes the same store, preserving siblings; the URL is changed only by an explicit choice', () => {
  const store = renderHook(usePreferences);
  const header = renderHook(useShellLanguage);
  const cookie = vi.spyOn(Document.prototype, 'cookie', 'set');
  act(() =>
    store.result.current.updatePreferences({
      theme: 'dark',
      explorer: 'cexplorer',
    }),
  );
  act(() => header.result.current('sw'));
  expect(store.result.current.preferences).toMatchObject({
    theme: 'dark',
    explorer: 'cexplorer',
    language: 'sw',
  });
  expect(navigate).toHaveBeenCalledExactlyOnceWith(
    '/dreps/list?search=ada#votes',
    { locale: 'sw' },
  );
  navigate.mockClear();
  act(() => store.result.current.setPreference('language', 'ja'));
  expect(navigate).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/de/dreps/list');
  expect(cookie).not.toHaveBeenCalled();
});

test('preference updates are absent from a real axios request configuration', async () => {
  const store = renderHook(usePreferences);
  const cookie = vi.spyOn(Document.prototype, 'cookie', 'set');
  const requests = vi.fn(async (config) => ({
    data: {},
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));
  const adapter = axiosInstance.defaults.adapter;
  axiosInstance.defaults.adapter = requests;
  try {
    act(() =>
      store.result.current.updatePreferences({
        theme: 'dark',
        language: 'vi',
        explorer: 'adastat',
        governanceActionView: 'govtool',
        adaAmounts: 'short',
        dates: 'relative',
        timeOfDay: 'local',
      }),
    );
    expect(requests).not.toHaveBeenCalled();
    await axiosInstance.get('/metrics');
    const request = requests.mock.calls[0][0];
    expect(request.url).toBe('/metrics');
    expect(request.data).toBeUndefined();
    expect(request.params).toBeUndefined();
    expect(Object.keys(request.headers.toJSON())).toEqual(['Accept']);
    expect(JSON.stringify(request.headers)).not.toMatch(
      /theme|language|explorer|governanceActionView|adaAmounts|dates|timeOfDay/,
    );
    expect(sessionStorage.getItem('1694.preferences')).toBeNull();
    expect(cookie).not.toHaveBeenCalled();
  } finally {
    axiosInstance.defaults.adapter = adapter;
  }
});
