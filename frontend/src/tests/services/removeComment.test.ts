import { expect, it, vi } from 'vitest';
import axiosInstance from '@/services/axiosInstance';
import { postRemoveComment } from '@/services/requests/postRemoveComment';

vi.mock('@/services/axiosInstance', () => ({ default: { post: vi.fn() } }));
it('removes a response by id without sending text or an author hint', async () => {
  vi.mocked(axiosInstance.post).mockResolvedValue({ data: { removed: 7 } });
  expect(await postRemoveComment(1, 'note', 7)).toEqual({ removed: 7 });
  expect(axiosInstance.post).toHaveBeenCalledWith('/comments/1/note/remove', {
    id: 7,
  });
});
