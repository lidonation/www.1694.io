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
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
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

test('a treasury match opens by its governance action ID only', async () => {
  const at = (id: string) =>
    Page({
      params: Promise.resolve({ parts: ['treasury', id] }),
      searchParams: Promise.resolve({}),
    });
  const id = canonicalGovernanceActionId(`${'a'.repeat(64)}#0`)!;
  expect(await at(id)).toBeTruthy();
  for (const other of [`${'a'.repeat(64)}#0`, id.toUpperCase(), 'nonsense'])
    await expect(at(other)).rejects.toThrow('not-found');
});
