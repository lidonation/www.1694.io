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

test('requires a loaded version and refuses a mismatched note ID', async () => {
  const note = {
    id: 8,
    author: { drepId: 2, voterId: 'drep' },
    title: 'Title',
    content: 'Note content',
    tag: [],
    visibility: 'myself',
    version: 3,
    createdAt: '2026-07-07T00:00:00.000Z',
    publishedAt: null,
    editedAt: null,
    links: [],
    uploads: [],
    comments: [],
  };
  get.mockResolvedValue({ data: note });
  await expect(
    getEditableNote('7', new AbortController().signal),
  ).rejects.toThrow('Mismatched');
  get.mockResolvedValue({ data: { ...note, id: 7, version: undefined } });
  await expect(
    getEditableNote('7', new AbortController().signal),
  ).rejects.toThrow();
});
