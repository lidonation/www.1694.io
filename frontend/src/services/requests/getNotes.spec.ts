import { describe, expect, it, vi } from 'vitest';
import axiosInstance from '../axiosInstance';
import { getNotes } from './getNotes';
vi.mock('../axiosInstance', () => ({ default: { get: vi.fn() } }));
describe('global notes request compatibility', () => {
  it('never sends reader keys and unwraps the readable page for the legacy list', async () => {
    const notes = [{ note_id: 1, note_title: 'Public' }];
    vi.mocked(axiosInstance.get).mockResolvedValue({
      data: { notes, total: 1, delegationCheckFailed: false },
    });
    expect(await getNotes(12, 'before')).toBe(notes);
    expect(axiosInstance.get).toHaveBeenCalledWith('/notes/all', {
      params: { currentNoteCursor: 12, request: 'before' },
    });
  });
});
