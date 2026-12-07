import { expect, test, vi } from 'vitest';
vi.mock('@/components/review/ReviewArea', () => ({ ReviewArea: () => null }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not-found');
  },
}));
import Page, {
  generateMetadata,
} from '@/app/[locale]/review/[[...parts]]/page';
test('the server serves a valid Ties item, rejects invalid IDs, and keeps noindex metadata', async () => {
  const props = {
    params: Promise.resolve({
      parts: ['ties', '12345678-1234-4234-8234-123456789012'],
    }),
    searchParams: Promise.resolve({}),
  };
  expect(await Page(props)).toBeTruthy();
  expect((await generateMetadata(props)).robots).toEqual({
    index: false,
    follow: false,
  });
  await expect(
    Page({
      params: Promise.resolve({ parts: ['ties', 'not-a-uuid'] }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toThrow('not-found');
});
