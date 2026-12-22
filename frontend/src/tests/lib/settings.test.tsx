import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { Setting } from '@/lib/settings/service';
import { LEGACY_AI_PANEL_KEY, PREFERENCES_KEY } from '@/lib/preferences/types';

async function openPage() {
  cleanup();
  vi.resetModules();
  const database = await import('@/lib/settings/database');
  const { usePreferences } = await import('@/hooks/usePreferences');
  const { settings } = await import('@/lib/settings/service');
  const hooks = await import('@/hooks/useSettings');
  return { ...database, ...hooks, usePreferences, settings };
}
const openSetting: Setting<boolean> = {
  key: 'test.open',
  fallback: false,
  schema: z.boolean(),
};
const saved = () => JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null');

beforeEach(() => {
  indexedDB = new IDBFactory();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('a preference is stored in the settings database and removed by reset', async () => {
  const page = await openPage();
  const { result } = renderHook(page.usePreferences);
  act(() => result.current.setPreference('explorer', 'cexplorer'));
  await waitFor(async () =>
    expect(await page.readSetting(PREFERENCES_KEY)).toEqual({
      v: 1,
      explorer: 'cexplorer',
    }),
  );
  act(() => result.current.reset());
  await waitFor(async () =>
    expect(await page.readSetting(PREFERENCES_KEY)).toBeUndefined(),
  );
});

test('choices made before the database existed are copied into it', async () => {
  localStorage.setItem(PREFERENCES_KEY, '{"v":1,"theme":"dark"}');
  const page = await openPage();
  renderHook(page.usePreferences);
  await waitFor(async () =>
    expect(await page.readSetting(PREFERENCES_KEY)).toEqual({
      v: 1,
      theme: 'dark',
    }),
  );
});

test('the database gives preferences back when localStorage was cleared, dropping unknown values', async () => {
  const first = await openPage();
  await first.writeSetting(PREFERENCES_KEY, {
    v: 1,
    textSize: 'large',
    explorer: 'unknown',
  });
  const page = await openPage();
  const { result } = renderHook(page.usePreferences);
  await waitFor(() =>
    expect(result.current.preferences).toMatchObject({
      textSize: 'large',
      explorer: 'cardanoscan',
    }),
  );
  expect(saved()).toEqual({ v: 1, textSize: 'large' });
  expect(document.documentElement.dataset.textSize).toBe('large');
});

test('a choice made while the database is being read is never overwritten by it', async () => {
  const first = await openPage();
  await first.writeSetting(PREFERENCES_KEY, { v: 1, theme: 'dark' });
  const page = await openPage();
  const { result } = renderHook(page.usePreferences);
  act(() => result.current.setPreference('theme', 'light'));
  await waitFor(async () =>
    expect(await page.readSetting(PREFERENCES_KEY)).toEqual({
      v: 1,
      theme: 'light',
    }),
  );
  expect(result.current.preferences.theme).toBe('light');
});

test('an AI panel left open before it was a preference stays open, and closing it sticks', async () => {
  localStorage.setItem(LEGACY_AI_PANEL_KEY, 'true');
  const page = await openPage();
  const { result } = renderHook(page.usePreferences);
  expect(result.current.preferences.aiPanel).toBe('on');
  act(() => result.current.setPreference('aiPanel', 'off'));
  expect(localStorage.getItem(LEGACY_AI_PANEL_KEY)).toBeNull();
  const next = await openPage();
  expect(
    renderHook(next.usePreferences).result.current.preferences.aiPanel,
  ).toBe('off');
});

test('text size and reduced motion mark the document and leave it with reset', async () => {
  const page = await openPage();
  const { result } = renderHook(page.usePreferences);
  const root = document.documentElement;
  act(() =>
    result.current.updatePreferences({
      textSize: 'largest',
      reduceMotion: 'on',
    }),
  );
  const { prefersReducedMotion } = await import('@/lib/motion');
  expect(root.dataset.textSize).toBe('largest');
  expect(prefersReducedMotion()).toBe(true);
  delete root.dataset.textSize;
  delete root.dataset.motion;
  const { initializeTheme } = await import('@/lib/theme/bootstrap');
  initializeTheme();
  expect(root.dataset).toMatchObject({ textSize: 'largest', motion: 'reduce' });
  act(() => result.current.reset());
  expect(root.dataset.textSize).toBeUndefined();
  expect(prefersReducedMotion()).toBe(false);
});

test('a setting is remembered across pages, and an invalid stored value is ignored', async () => {
  let page = await openPage();
  const first = renderHook(() => page.useSetting(openSetting));
  expect(first.result.current[0]).toBe(false);
  act(() => first.result.current[1](true));
  expect(first.result.current[0]).toBe(true);
  await waitFor(async () =>
    expect(await page.readSetting('test.open')).toBe(true),
  );
  page = await openPage();
  const second = renderHook(() => page.useSetting(openSetting));
  await waitFor(() => expect(second.result.current[0]).toBe(true));
  await page.writeSetting('test.open', 'yes');
  page = await openPage();
  await page.settings.load();
  expect(page.settings.get(openSetting)).toBe(false);
});

test('blocked database storage keeps settings working for the page', async () => {
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  const page = await openPage();
  const open = renderHook(() => page.useSetting(openSetting));
  const { result } = renderHook(page.usePreferences);
  await act(async () => {
    open.result.current[1](true);
    result.current.setPreference('theme', 'dark');
  });
  expect(open.result.current[0]).toBe(true);
  expect(result.current.status).toBe('saved');
  expect(saved()).toEqual({ v: 1, theme: 'dark' });
});

test('a page opened before any component reads preferences respects visited pages being off', async () => {
  localStorage.setItem(PREFERENCES_KEY, '{"v":1,"recentVisits":"off"}');
  const page = await openPage();
  await page.settings.load();
  const visits = await import('@/lib/recentVisits');
  visits.trackVisit({ kind: 'drep', href: '/dreps/ada', title: 'Ada' });
  expect(visits.readRecentVisits()).toEqual([]);
});

test('a page opened while preferences are being restored waits before it is remembered', async () => {
  const first = await openPage();
  await first.writeSetting(PREFERENCES_KEY, { v: 1, recentVisits: 'off' });
  await openPage();
  vi.doMock('@/navigation', () => ({ usePathname: () => '/dreps/ada' }));
  document.title = 'Ada · 1694.io';
  const { RecentVisitTracker } =
    await import('@/components/search/RecentVisitTracker');
  const visits = await import('@/lib/recentVisits');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  render(<RecentVisitTracker />);
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  await waitFor(() => expect(saved()).toEqual({ v: 1, recentVisits: 'off' }));
  expect(visits.readRecentVisits()).toEqual([]);
  vi.doUnmock('@/navigation');
});

test('an in-page link jumps instead of gliding when Preferences reduces motion', async () => {
  const { scrollToElement } = await import('@/lib/utils');
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const target = document.body.appendChild(document.createElement('div'));
  target.id = 'comments';
  const click = () => scrollToElement(new Event('click'), 'comments');
  try {
    click();
    expect(scroll).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: 'smooth' }),
    );
    document.documentElement.dataset.motion = 'reduce';
    click();
    expect(scroll).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: 'instant' }),
    );
  } finally {
    delete document.documentElement.dataset.motion;
    target.remove();
  }
});

test('turning off visited pages stops recording and hides the list', async () => {
  const page = await openPage();
  await page.settings.load();
  const visits = await import('@/lib/recentVisits');
  const { result } = renderHook(page.usePreferences);
  const recent = renderHook(visits.useRecentVisits);
  const visit = (title: string) =>
    act(() =>
      visits.trackVisit({ kind: 'drep', href: `/dreps/${title}`, title }),
    );
  visit('Ada');
  expect(recent.result.current).toHaveLength(1);
  act(() => result.current.setPreference('recentVisits', 'off'));
  visit('Grace');
  expect(recent.result.current).toEqual([]);
  act(() => result.current.setPreference('recentVisits', 'on'));
  expect(recent.result.current.map(({ title }) => title)).toEqual(['Ada']);
});
