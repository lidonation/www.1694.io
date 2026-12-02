import { beforeEach, expect, test, vi } from 'vitest';
import { getEditableNote } from '@/services/requests/getEditableNote';
const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
beforeEach(() => get.mockReset());
test('asks the server for owner-only content, never a public prefill', async () => {
  get.mockResolvedValue({ data: { status: 'unavailable' } });
  await expect(
    getEditableNote('7', new AbortController().signal),
  ).rejects.toThrow();
  expect(get).toHaveBeenCalledWith(
    '/notes/7/single',
    expect.objectContaining({ params: { ownerOnly: 'true' } }),
  );
});
test('invalid IDs never request content', async () => {
  await expect(
    getEditableNote('0', new AbortController().signal),
  ).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
