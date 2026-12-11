import { beforeEach, expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMboUrl } from '@/hooks/useMboUrl';
const nav = vi.hoisted(() => ({
  current: '',
  router: { replace: vi.fn(), push: vi.fn() },
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => '/de/cardano-mbos-groups',
  useRouter: () => nav.router,
}));
beforeEach(() => {
  nav.current = '';
  vi.clearAllMocks();
});
test('composes rapid changes, uses replace for search, and Back restores the URL without storage', () => {
  const storage = vi.spyOn(Storage.prototype, 'getItem');
  const { result, rerender } = renderHook(() => useMboUrl());
  act(() => result.current.write({ kind: 'mbo' }));
  act(() => result.current.write({ role: 'both' }));
  expect(nav.router.push).toHaveBeenLastCalledWith(
    '/de/cardano-mbos-groups?kind=mbo&role=both',
    { scroll: false },
  );
  nav.current = 'kind=mbo';
  rerender();
  expect(result.current.state.role).toBe('both');
  nav.current = 'kind=mbo&role=both';
  rerender();
  act(() => result.current.write({ q: ' PRAGMA ' }));
  expect(nav.router.replace).toHaveBeenLastCalledWith(
    '/de/cardano-mbos-groups?q=PRAGMA&kind=mbo&role=both',
    { scroll: false },
  );
  nav.current = 'q=PRAGMA&kind=mbo&role=both';
  rerender();
  nav.current = 'kind=mbo';
  rerender();
  expect(result.current.state).toEqual({ q: '', kind: 'mbo' });
  expect(storage).not.toHaveBeenCalled();
  storage.mockRestore();
});
test('the dropped-kind notice survives its canonical replacement', () => {
  nav.current = 'kind=unknown&role=administrator';
  const { result, rerender } = renderHook(() => useMboUrl());
  expect(nav.router.replace).toHaveBeenCalledWith(
    '/de/cardano-mbos-groups?role=administrator',
    { scroll: false },
  );
  nav.current = 'role=administrator';
  rerender();
  expect(result.current.dropped).toContain('kind');
});

test('choosing the default clears a corrected-cycle notice even without another navigation', () => {
  nav.current = 'cycle=bad%2Fvalue';
  const { result, rerender } = renderHook(() => useMboUrl(true));
  nav.current = '';
  rerender();
  expect(result.current.dropped).toContain('cycle');
  act(() => result.current.write({ cycle: undefined }));
  expect(result.current.dropped).not.toContain('cycle');
});
