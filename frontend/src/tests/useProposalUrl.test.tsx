import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useProposalUrl } from '@/hooks/useProposalUrl';

const nav = vi.hoisted(() => ({
  address: '',
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}));
beforeEach(() => {
  nav.address = 'group=intersect&cycle=2025-cardano-budget';
  vi.clearAllMocks();
});

test.each([
  { group: 'amaru', cycle: undefined },
  { cycle: 'cardano-budget-2026' },
])('pushes intentional scope changes %j', (changes) => {
  const { result } = renderHook(useProposalUrl);
  act(() => result.current.write(changes));
  expect(nav.push).toHaveBeenCalledExactlyOnceWith(
    `?${new URLSearchParams(result.current.query)}`,
    { scroll: false },
  );
  expect(nav.replace).not.toHaveBeenCalled();
});

test('keeps discovery edits as replacements even when the scope is included unchanged', () => {
  const { result } = renderHook(useProposalUrl);
  act(() =>
    result.current.write({
      group: 'intersect',
      cycle: '2025-cardano-budget',
      search: 'Midgard',
    }),
  );
  expect(nav.replace).toHaveBeenCalledOnce();
  expect(nav.push).not.toHaveBeenCalled();
  act(() => result.current.write({ search: 'Midgard' }));
  expect(nav.replace).toHaveBeenCalledOnce();
});

test('acknowledges pending selections then restores scope and search on Back/Forward without writing', () => {
  const initial = `${nav.address}&search=Midgard`;
  nav.address = initial;
  const { result, rerender } = renderHook(useProposalUrl);
  act(() => result.current.write({ cycle: 'cardano-budget-2026' }));
  const cycle = new URLSearchParams(result.current.query).toString();
  act(() => result.current.write({ group: 'amaru', cycle: undefined }));
  const group = new URLSearchParams(result.current.query).toString();
  nav.address = cycle;
  rerender();
  expect(result.current.query.group).toBe('amaru');
  nav.address = group;
  rerender();
  vi.clearAllMocks();
  for (const address of [cycle, initial, cycle, group]) {
    nav.address = address;
    rerender();
    expect(result.current.query).toEqual(
      Object.fromEntries(new URLSearchParams(address)),
    );
    expect(result.current.externalSearch.query).toBe('Midgard');
  }
  expect(nav.replace).not.toHaveBeenCalled();
  expect(nav.push).not.toHaveBeenCalled();
});
