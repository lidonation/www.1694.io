import { beforeEach, expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useEntityDirectoryUrl } from '@/hooks/useEntityDirectoryUrl';
const nav = vi.hoisted(() => ({
  current: '',
  router: { replace: vi.fn(), push: vi.fn() },
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => '/en/cardano-treasury-funded-entities',
  useRouter: () => nav.router,
}));
beforeEach(() => {
  nav.current = '';
  vi.clearAllMocks();
});
test('rapid writes compose, discovery resets page, and intermediate navigation does not rewind later state', () => {
  nav.current = 'page=2';
  const { result, rerender } = renderHook(useEntityDirectoryUrl);
  act(() => result.current.write({ kind: 'company' }));
  expect(result.current.state).toMatchObject({ kind: 'company', page: 1 });
  act(() => result.current.write({ profile: 'claimed' }));
  expect(nav.router.push).toHaveBeenLastCalledWith(
    '/en/cardano-treasury-funded-entities?kind=company&profile=claimed',
    { scroll: false },
  );
  nav.current = 'kind=company';
  rerender();
  expect(result.current.state.profile).toBe('claimed');
  nav.current = 'kind=company&profile=claimed';
  rerender();
  act(() => result.current.write({ q: ' Ada ' }));
  expect(nav.router.replace).toHaveBeenLastCalledWith(
    '/en/cardano-treasury-funded-entities?q=Ada&kind=company&profile=claimed',
    { scroll: false },
  );
  nav.current = 'kind=company&page=2';
  rerender();
  expect(result.current.state).toEqual({ q: '', kind: 'company', page: 2 });
});
test('canonical replacement retains its dropped-key notice and never restores directory state from storage', () => {
  const read = vi.spyOn(Storage.prototype, 'getItem');
  nav.current = 'kind=company&kind=person&junk=yes&page=0';
  const { result, rerender } = renderHook(useEntityDirectoryUrl);
  expect(result.current.dropped).toEqual(['kind', 'junk', 'page']);
  expect(nav.router.replace).toHaveBeenCalledWith(
    '/en/cardano-treasury-funded-entities?kind=company',
    { scroll: false },
  );
  nav.current = 'kind=company';
  rerender();
  expect(result.current.dropped).toEqual(['kind', 'junk', 'page']);
  expect(read).not.toHaveBeenCalled();
  read.mockRestore();
});
test('the table view survives a search, a filter, a sort, Back and a reload', () => {
  nav.current = 'view=table';
  const { result, rerender } = renderHook(useEntityDirectoryUrl);
  const follow = (query: string) => {
    nav.current = query;
    rerender();
    expect(result.current.state.view).toBe('table');
  };
  act(() => result.current.write({ q: 'Ada' }));
  follow('view=table&q=Ada');
  act(() => result.current.write({ kind: 'company' }));
  follow('view=table&q=Ada&kind=company');
  act(() => result.current.write({ sort: 'last-award', dir: 'asc' }));
  expect(nav.router.push).toHaveBeenLastCalledWith(
    '/en/cardano-treasury-funded-entities?view=table&q=Ada&kind=company&sort=last-award&dir=asc',
    { scroll: false },
  );
  follow('view=table&q=Ada&kind=company&sort=last-award&dir=asc');
  follow('view=table&q=Ada&kind=company');
  expect(renderHook(useEntityDirectoryUrl).result.current).toMatchObject({
    state: { view: 'table', q: 'Ada', kind: 'company' },
    dropped: [],
  });
  expect(nav.router.replace).toHaveBeenCalledTimes(1);
});
