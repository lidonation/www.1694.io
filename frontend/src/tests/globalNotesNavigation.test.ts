import { afterEach, expect, test, vi } from 'vitest';
import {
  globalNotesDetailHref,
  globalNotesReturnHref,
  rememberGlobalNotesPosition,
  readGlobalNotesPosition,
} from '@/lib/globalNotesNavigation';
test('global return context keeps page and network without accepting a redirect address', () => {
  const href = globalNotesDetailHref('/dreps/drep_a/notes/8', 2, 'preview');
  expect(href).toBe(
    '/dreps/drep_a/notes/8?notesFrom=global&notesPage=2&network=preview',
  );
  expect(globalNotesReturnHref(href.split('?')[1], '/dreps/drep_a/notes')).toBe(
    '/dreps/notes?page=2&network=preview',
  );
  for (const search of [
    '',
    'notesFrom=https://evil.test',
    'notesFrom=//evil.test',
  ])
    expect(globalNotesReturnHref(search, '/dreps/drep_a/notes')).toBe(
      '/dreps/drep_a/notes',
    );
  for (const value of ['0', '-1', 'abc', '2&notesPage=3'])
    expect(
      globalNotesReturnHref(`notesFrom=global&notesPage=${value}`, '/fallback'),
    ).toBe('/dreps/notes');
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});
test('safe position metadata survives router history replacement but never applies to another list address', () => {
  window.history.replaceState(
    null,
    '',
    '/en/dreps/notes?page=2&network=preview',
  );
  rememberGlobalNotesPosition({ id: 20, top: 1234 });
  window.history.replaceState(null, '');
  expect(readGlobalNotesPosition()).toMatchObject({ id: 20, top: 1234 });
  expect(sessionStorage.getItem('1694.globalNotesReturn')).not.toMatch(
    /title|total|content/,
  );
  window.history.replaceState(null, '', '/en/dreps/notes?page=1');
  expect(readGlobalNotesPosition()).toBeNull();
});
test('blocked storage and malformed metadata do not break navigation', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });
  rememberGlobalNotesPosition({ id: 20, top: 1234 });
  expect(readGlobalNotesPosition()).toMatchObject({ id: 20, top: 1234 });
  window.history.replaceState(
    { __1694GlobalNotesReturn: { id: -1, top: Infinity } },
    '',
  );
  expect(readGlobalNotesPosition()).toBeNull();
});
