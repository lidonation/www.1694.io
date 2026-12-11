import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance from '../axiosInstance';
import { getGlobalNotes, getNotes } from './getNotes';
import { noteCard } from '@/tests/fixtures/profileNotes';
vi.mock('../axiosInstance', () => ({ default: { get: vi.fn() } }));
const card = {
  ...noteCard(1),
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: '2026-01-01T00:00:00.000Z',
  author: { drepId: 1, voterId: 'drep-a', displayName: 'Ada', imageUrl: null },
  viewerReactions: ['like'],
};
const envelope = {
  notes: [card],
  total: 23,
  page: 1,
  pageSize: 10,
  totalPages: 3,
  hasMore: true,
  nextCursor: '1',
  delegationCheckFailed: false,
  readerScope: 'a'.repeat(64),
};
beforeEach(() => vi.clearAllMocks());
describe('global notes request compatibility', () => {
  it('returns a validated bounded envelope for numbered-page restoration, including exhaustion', async () => {
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: envelope });
    expect(await getGlobalNotes(1)).toEqual(envelope);
    expect(axiosInstance.get).toHaveBeenCalledWith('/notes/all', {
      params: { page: 1 },
      signal: undefined,
    });
    const last = {
      ...envelope,
      notes: [],
      page: 999,
      hasMore: false,
      nextCursor: null,
    };
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: last });
    expect(await getGlobalNotes(999)).toEqual(last);
  });
  it('never sends reader keys and adapts compact counts for the legacy list without expanding trees', async () => {
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: envelope });
    const [note] = await getNotes(12, 'before');
    expect(note).toMatchObject({
      note_id: 1,
      note_title: card.title,
      note_content: card.excerpt,
      responseCount: card.responseCount,
    });
    expect(note.reactions).toHaveLength(4);
    expect(note.reactions.find((r) => r.type === 'like')).toMatchObject({
      count: card.reactions.like,
      mine: true,
    });
    expect(note).not.toHaveProperty('comments');
    expect(axiosInstance.get).toHaveBeenCalledWith('/notes/all', {
      params: { currentNoteCursor: 12, request: 'before' },
    });
  });
  it('rejects invalid pages before sending and overfull/malformed responses', async () => {
    for (const page of [0, -1, 1.2, Infinity, 2147483648])
      await expect(getGlobalNotes(page)).rejects.toThrow();
    expect(axiosInstance.get).not.toHaveBeenCalled();
    vi.mocked(axiosInstance.get).mockResolvedValue({
      data: { ...envelope, notes: Array.from({ length: 11 }, () => card) },
    });
    await expect(getGlobalNotes()).rejects.toThrow();
  });
});
