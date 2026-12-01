import { beforeEach, expect, test, vi } from 'vitest';
import {
  getRationaleNote,
  getRationaleNotes,
} from '@/services/requests/getRationaleNotes';
const m = vi.hoisted(() => ({ get: vi.fn(), profile: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { get: m.get } }));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: m.profile,
}));
vi.mock('@/lib/profileRoute', () => ({ profileLookupId: (id: string) => id }));
beforeEach(() => {
  vi.clearAllMocks();
  m.profile.mockResolvedValue({ drep_id: 7 });
});
test('list and full-text requests opt into server session ownership, not caller identities', async () => {
  const controller = new AbortController();
  m.get
    .mockResolvedValueOnce({ data: { notes: [], nextCursor: null } })
    .mockResolvedValueOnce({
      data: {
        id: 4,
        title: 'Private',
        visibility: 'myself',
        content: 'Full **text**',
      },
    });
  expect(
    await getRationaleNotes('drep-owner', '12', controller.signal),
  ).toEqual({ notes: [], nextCursor: null });
  expect(m.get).toHaveBeenNthCalledWith(1, '/notes/drep/7', {
    params: { ownerOnly: 'true', cursor: '12' },
    signal: controller.signal,
  });
  expect(await getRationaleNote(4, controller.signal)).toEqual({
    id: 4,
    title: 'Private',
    sharing: 'myself',
    text: 'Full **text**',
    imagesRemoved: 0,
  });
  expect(m.get).toHaveBeenNthCalledWith(2, '/notes/4/single', {
    params: { ownerOnly: 'true' },
    signal: controller.signal,
  });
});
test('an unavailable profile or note cannot turn a card excerpt into a rationale', async () => {
  m.profile.mockResolvedValue({ drep_id: null });
  await expect(getRationaleNotes('missing')).rejects.toThrow();
  expect(m.get).not.toHaveBeenCalled();
  m.get.mockResolvedValue({
    data: { id: 4, excerpt: 'Not full text', visibility: 'myself' },
  });
  await expect(getRationaleNote(4)).rejects.toThrow();
});

test('later note pages reuse the resolved profile instead of looking it up again', async () => {
  m.get.mockResolvedValue({ data: { notes: [], nextCursor: null } });
  await getRationaleNotes('drep-paged');
  await getRationaleNotes('drep-paged', '9');
  expect(m.profile).toHaveBeenCalledTimes(1);
  expect(m.get).toHaveBeenLastCalledWith('/notes/drep/7', {
    params: { ownerOnly: 'true', cursor: '9' },
    signal: undefined,
  });
});

test('a full-text response without a string title is not copied', async () => {
  m.get.mockResolvedValue({
    data: { id: 4, title: null, visibility: 'myself', content: 'Text' },
  });
  await expect(getRationaleNote(4)).rejects.toThrow();
});
