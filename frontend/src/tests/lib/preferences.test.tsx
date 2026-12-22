import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import {
  defaultPreferences,
  preferenceOptions,
  PREFERENCES_KEY,
} from '@/lib/preferences/types';

let usePreferences: (typeof import('@/hooks/usePreferences'))['usePreferences'];
beforeEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetModules();
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('de-DE');
  ({ usePreferences } = await import('@/hooks/usePreferences'));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function saved() {
  return JSON.parse(localStorage.getItem(PREFERENCES_KEY) || 'null');
}

test('browser defaults include Show and no entry is written on mount', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const { result } = renderHook(usePreferences);
  expect(result.current.preferences).toEqual(defaultPreferences('de'));
  expect(result.current.status).toBe('saved');
  expect(write).not.toHaveBeenCalled();
  expect(preferenceOptions.explorer).toEqual([
    'cardanoscan',
    'cexplorer',
    'adastat',
  ]);
  expect(result.current.preferences.adaHandles).toBe('show');
});

test.each(['fr-FR', ''])(
  'unsupported browser language %s defaults to English',
  (language) => {
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(language);
    expect(renderHook(usePreferences).result.current.preferences.language).toBe(
      'en',
    );
  },
);

test.each([
  'null',
  '[]',
  'true',
  '42',
  '"dark"',
  '{bad',
  '{"v":2,"theme":"dark"}',
  '{"theme":"dark"}',
])('unreadable or unversioned data %s is safe', (raw) => {
  localStorage.setItem(PREFERENCES_KEY, raw);
  expect(renderHook(usePreferences).result.current.preferences).toEqual(
    defaultPreferences('de'),
  );
});

test('valid fields win independently; unknown keys/values and navigation state never persist', () => {
  localStorage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({
      v: 1,
      explorer: 'cexplorer',
      theme: 'bad',
      language: 'ja',
      governanceActionView: 'bad',
      page: 4,
      filters: ['x'],
      dates: null,
    }),
  );
  const { result } = renderHook(usePreferences);
  expect(result.current.preferences).toEqual({
    ...defaultPreferences('de'),
    explorer: 'cexplorer',
    language: 'ja',
  });
  act(() => result.current.setPreference('adaAmounts', 'short'));
  expect(saved()).toEqual({
    v: 1,
    explorer: 'cexplorer',
    language: 'ja',
    adaAmounts: 'short',
  });
  act(() =>
    result.current.updatePreferences(
      JSON.parse('{"theme":"invalid","page":7}'),
    ),
  );
  expect(result.current.preferences.theme).toBe('system');
  expect(saved()).not.toHaveProperty('page');
});

test('every allowed governance view round-trips, independently of explorer', () => {
  const { result, unmount } = renderHook(usePreferences);
  for (const governanceActionView of preferenceOptions.governanceActionView) {
    act(() =>
      result.current.setPreference(
        'governanceActionView',
        governanceActionView,
      ),
    );
    expect(result.current.preferences.governanceActionView).toBe(
      governanceActionView,
    );
    expect(saved()?.governanceActionView).toBe(
      governanceActionView === '1694' ? undefined : governanceActionView,
    );
    act(() => result.current.setPreference('explorer', 'adastat'));
    expect(result.current.preferences.governanceActionView).toBe(
      governanceActionView,
    );
  }
  act(() => result.current.setPreference('governanceActionView', 'govtool'));
  expect(result.current.preferences.explorer).toBe('adastat');
  unmount();
  expect(renderHook(usePreferences).result.current.preferences).toMatchObject({
    explorer: 'adastat',
    governanceActionView: 'govtool',
  });
});

test('sparse writes apply all choices at once across hook consumers', () => {
  const first = renderHook(usePreferences);
  const second = renderHook(usePreferences);
  act(() =>
    first.result.current.updatePreferences({
      explorer: 'cexplorer',
      governanceActionView: 'adastat',
      theme: 'dark',
      language: 'sw',
      adaAmounts: 'short',
      dates: 'relative',
      timeOfDay: 'local',
      adaHandles: 'hide',
      textSize: 'large',
      reduceMotion: 'on',
      aiPanel: 'on',
      recentVisits: 'off',
    }),
  );
  expect(second.result.current.preferences).toEqual(
    first.result.current.preferences,
  );
  expect(saved()).toEqual({ v: 1, ...first.result.current.preferences });
  act(() => first.result.current.updatePreferences(defaultPreferences('de')));
  expect(localStorage.getItem(PREFERENCES_KEY)).toBeNull();
});

test('failed writes keep all tab choices across remount, and retry writes once', () => {
  const first = renderHook(usePreferences);
  const write = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('quota');
    });
  act(() =>
    first.result.current.updatePreferences({
      theme: 'dark',
      language: 'vi',
      governanceActionView: 'govtool',
    }),
  );
  expect(first.result.current.status).toBe('not saved');
  first.unmount();
  const second = renderHook(usePreferences);
  expect(second.result.current.preferences).toMatchObject({
    theme: 'dark',
    language: 'vi',
    governanceActionView: 'govtool',
  });
  write.mockRestore();
  const retry = vi.spyOn(Storage.prototype, 'setItem');
  act(() => second.result.current.retry());
  expect(retry).toHaveBeenCalledTimes(1);
  expect(second.result.current.status).toBe('saved');
  expect(saved()).toMatchObject({
    theme: 'dark',
    language: 'vi',
    governanceActionView: 'govtool',
  });
});

test('denied localStorage getter/read does not break a page or lose tab choices', () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('blocked');
  });
  const { result } = renderHook(usePreferences);
  expect(result.current.status).toBe('not saved');
  act(() => result.current.setPreference('explorer', 'cexplorer'));
  expect(result.current.preferences.explorer).toBe('cexplorer');
  expect(result.current.status).toBe('not saved');
});

test('reset removes the entry and all seven defaults return; failed removal retries removal', () => {
  const { result } = renderHook(usePreferences);
  act(() =>
    result.current.updatePreferences({
      theme: 'dark',
      governanceActionView: 'govtool',
      explorer: 'adastat',
      language: 'sw',
      adaAmounts: 'short',
      dates: 'relative',
      timeOfDay: 'local',
    }),
  );
  const remove = vi
    .spyOn(Storage.prototype, 'removeItem')
    .mockImplementation(() => {
      throw new Error('blocked');
    });
  act(() => result.current.reset());
  expect(result.current.preferences).toEqual(defaultPreferences('de'));
  expect(result.current.status).toBe('not saved');
  remove.mockRestore();
  const retry = vi.spyOn(Storage.prototype, 'removeItem');
  act(() => result.current.retry());
  expect(retry).toHaveBeenCalledExactlyOnceWith(PREFERENCES_KEY);
  expect(result.current.status).toBe('reset');
  expect(localStorage.getItem(PREFERENCES_KEY)).toBeNull();
});

test('cross-tab changes/removals/clear affect all fields; unrelated/session events do not', () => {
  const { result } = renderHook(usePreferences);
  function event(key: string | null, area: Storage = localStorage) {
    act(() =>
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          storageArea: area,
          newValue: '{"v":1,"theme":"light"}',
        }),
      ),
    );
  }
  localStorage.setItem(
    PREFERENCES_KEY,
    '{"v":1,"theme":"dark","governanceActionView":"govtool","language":"ja"}',
  );
  event('other');
  event(PREFERENCES_KEY, sessionStorage);
  expect(result.current.preferences.theme).toBe('system');
  event(PREFERENCES_KEY);
  expect(result.current.preferences).toMatchObject({
    theme: 'dark',
    governanceActionView: 'govtool',
    language: 'ja',
  });
  act(() => result.current.setPreference('theme', 'light'));
  event(PREFERENCES_KEY);
  expect(result.current.preferences.theme).toBe('light');
  localStorage.removeItem(PREFERENCES_KEY);
  event(PREFERENCES_KEY);
  expect(result.current.preferences).toEqual(defaultPreferences('de'));
  act(() => result.current.setPreference('timeOfDay', 'local'));
  localStorage.clear();
  event(null);
  expect(result.current.preferences).toEqual(defaultPreferences('de'));
});

test('theme header adapter and store are one shared source', async () => {
  const { useTheme } = await import('@/hooks/useTheme');
  const theme = renderHook(useTheme);
  const preferences = renderHook(usePreferences);
  act(() => theme.result.current.setTheme('dark'));
  expect(preferences.result.current.preferences.theme).toBe('dark');
  act(() => preferences.result.current.setPreference('theme', 'light'));
  expect(theme.result.current.theme).toBe('light');
  expect(document.documentElement.dataset.theme).toBe('light');
});
