import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const drep = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const list = '/en/dreps/list?s=ada&on_chain=active&page=2';
const storageKey = '1694.directoryReturn';

// Each test gets a fresh module: "this document has not shown the list yet".
const load = () => import('@/lib/directoryReturn');
const stored = () => JSON.parse(sessionStorage.getItem(storageKey)!);

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  history.replaceState(null, '', list);
  Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
});
afterEach(() => vi.restoreAllMocks());

test('leaving for a profile records the list address, the DRep and the scroll position for this tab only', async () => {
  const { rememberDirectoryPosition, directoryReturnHref } = await load();
  history.replaceState({ kept: 'by the router' }, '');
  rememberDirectoryPosition(drep);
  expect(stored()).toEqual({
    search: '?s=ada&on_chain=active&page=2',
    drepId: drep,
    scrollY: 640,
  });
  expect(history.state).toMatchObject({ kept: 'by the router' });
  expect(directoryReturnHref(drep)).toBe(
    '/dreps/list?s=ada&on_chain=active&page=2',
  );
  expect(localStorage).toHaveLength(0);
});

test('the Back button returns the position kept on the list entry, every time that entry is revisited', async () => {
  const { rememberDirectoryPosition, takeDirectoryPosition } = await load();
  rememberDirectoryPosition(drep);
  expect(takeDirectoryPosition()).toEqual({ drepId: drep, scrollY: 640 });
  expect(takeDirectoryPosition()).toEqual({ drepId: drep, scrollY: 640 });
});

test('a fresh visit applies nothing and forgets the recorded list, even at the same address', async () => {
  const {
    rememberDirectoryPosition,
    takeDirectoryPosition,
    directoryReturnHref,
  } = await load();
  rememberDirectoryPosition(drep);
  // A typed address or a new tab is a new history entry with no state.
  history.pushState(null, '', list);
  expect(takeDirectoryPosition()).toBeNull();
  expect(sessionStorage.getItem(storageKey)).toBeNull();
  expect(directoryReturnHref(drep)).toBe('/dreps/list');
});

test.each(['reload', 'navigate'])(
  'a %s load of the list after a return leaves the browser in charge',
  async (type) => {
    const { rememberDirectoryPosition } = await load();
    rememberDirectoryPosition(drep);
    vi.resetModules();
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type, name: location.href } as unknown as PerformanceEntry,
    ]);
    const loaded = await load();
    expect(loaded.takeDirectoryPosition()).toBeNull();
    // Later in the same document, Back to that entry restores again.
    expect(loaded.takeDirectoryPosition()).toEqual({
      drepId: drep,
      scrollY: 640,
    });
    expect(loaded.directoryReturnHref(drep)).toContain('page=2');
  },
);

test('a Back load of the list from another document still returns to the row', async () => {
  const { rememberDirectoryPosition } = await load();
  rememberDirectoryPosition(drep);
  vi.resetModules();
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    {
      type: 'back_forward',
      name: location.href,
    } as unknown as PerformanceEntry,
  ]);
  expect((await load()).takeDirectoryPosition()).toEqual({
    drepId: drep,
    scrollY: 640,
  });
});

test('reloading the profile, then Back, still returns to the row', async () => {
  const { rememberDirectoryPosition } = await load();
  rememberDirectoryPosition(drep);
  vi.resetModules();
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    {
      type: 'reload',
      name: `${location.origin}/en/dreps/${drep}`,
    } as unknown as PerformanceEntry,
  ]);
  const afterProfileReload = await load();
  expect(afterProfileReload.takeDirectoryPosition()).toEqual({
    drepId: drep,
    scrollY: 640,
  });
});

test('the breadcrumb return applies once, and only on the list address that was left', async () => {
  const mod = await load();
  mod.rememberDirectoryPosition(drep);
  mod.requestDirectoryReturn(drep);
  history.pushState(null, '', list);
  expect(mod.takeDirectoryPosition()).toEqual({ drepId: drep, scrollY: 640 });
  expect(mod.directoryReturnHref(drep)).toContain('page=2');
  history.pushState(null, '', list);
  expect(mod.takeDirectoryPosition()).toBeNull();

  mod.rememberDirectoryPosition(drep);
  mod.requestDirectoryReturn(drep);
  history.pushState(null, '', '/en/dreps/list?page=3');
  expect(mod.takeDirectoryPosition()).toBeNull();
});

test('another profile, or one opened directly, gets the plain list', async () => {
  const mod = await load();
  expect(mod.directoryReturnHref(drep)).toBe('/dreps/list');
  mod.rememberDirectoryPosition(drep);
  expect(mod.directoryReturnHref('drep1other')).toBe('/dreps/list');
  mod.requestDirectoryReturn('drep1other');
  history.pushState(null, '', list);
  expect(mod.takeDirectoryPosition()).toBeNull();
});

test.each([
  ['not JSON', '{'],
  [
    'an address off the list',
    { search: '//evil.example', drepId: drep, scrollY: 1 },
  ],
  ['a missing DRep', { search: '?page=2', scrollY: 1 }],
  [
    'a scroll position that is not a number',
    { search: '', drepId: drep, scrollY: 'top' },
  ],
])('a tampered record (%s) is ignored', async (_name, value) => {
  sessionStorage.setItem(
    storageKey,
    typeof value === 'string' ? value : JSON.stringify(value),
  );
  const { directoryReturnHref } = await load();
  expect(directoryReturnHref(drep)).toBe('/dreps/list');
});

test.each([
  ['text', 'top'],
  ['no DRep', { scrollY: 1 }],
  ['no scroll position', { drepId: drep, scrollY: null }],
])('malformed history state (%s) restores nothing', async (_name, value) => {
  const { takeDirectoryPosition } = await load();
  history.replaceState({ __1694DirectoryReturn: value }, '', list);
  expect(takeDirectoryPosition()).toBeNull();
});

test('blocked storage never breaks opening a profile or the list', async () => {
  const mod = await load();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('denied', 'SecurityError');
  });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('denied', 'SecurityError');
  });
  expect(() => mod.rememberDirectoryPosition(drep)).not.toThrow();
  expect(mod.directoryReturnHref(drep)).toBe('/dreps/list');
  // The Back button still works from the history entry alone.
  expect(mod.takeDirectoryPosition()).toEqual({ drepId: drep, scrollY: 640 });
});

test('only an unmodified primary click counts as leaving in this tab', async () => {
  const { isPlainClick } = await load();
  const click = (init: MouseEventInit) => new MouseEvent('click', init);
  expect(isPlainClick(click({ button: 0 }))).toBe(true);
  for (const init of [
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ])
    expect(isPlainClick(click(init))).toBe(false);
});
