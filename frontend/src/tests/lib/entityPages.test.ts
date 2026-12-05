import { expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));

const pages = import.meta.glob(
  '../../app/\[locale\]/cardano-treasury-funded-entities/**/page.tsx',
);
test('all six unbuilt profile pages are real not-found pages, not empty frames', async () => {
  expect(
    Object.keys(pages).filter((path) => path.includes('[slug]')),
  ).toHaveLength(6);
  for (const [path, load] of Object.entries(pages)) {
    if (!path.includes('[slug]')) continue;
    const page = (await load()) as {
      default: () => never;
      metadata?: { robots: { index: boolean; follow: boolean } };
    };
    expect(() => page.default(), path).toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    if (/\/(edit|wallets|claim|dispute)\//.test(path))
      expect(page.metadata?.robots, path).toEqual({
        index: false,
        follow: true,
      });
  }
});
