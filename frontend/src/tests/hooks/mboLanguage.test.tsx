import { expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useShellLanguage } from '@/hooks/useShellLanguage';
const nav = vi.hoisted(() => ({
  path: '/cardano-mbos-groups',
  replace: vi.fn(),
}));
vi.mock('@/navigation', () => ({
  usePathname: () => nav.path,
  useRouter: () => ({ replace: nav.replace }),
}));
vi.mock('@/lib/preferences/store', () => ({ setPreference: vi.fn() }));
test.each([
  ['/cardano-mbos-groups', '?q=Amaru&kind=group&role=recipient'],
  ['/cardano-mbos-groups/cardano-builder-dao', '?cycle=round-2'],
])('language change preserves %s and its entire query', (path, query) => {
  nav.path = path;
  window.history.replaceState(null, '', `/en${path}${query}#record`);
  const { result } = renderHook(useShellLanguage);
  act(() => result.current('de'));
  expect(nav.replace).toHaveBeenLastCalledWith(`${path}${query}#record`, {
    locale: 'de',
  });
});
