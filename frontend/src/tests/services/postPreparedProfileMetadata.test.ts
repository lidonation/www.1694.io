import { beforeEach, expect, test, vi } from 'vitest';
import { postPreparedProfileMetadata } from '@/services/requests/postPreparedProfileMetadata';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: { post } }));

beforeEach(() => post.mockReset());

test('publishes the exact prepared bytes and returns the first-party gateway URL', async () => {
  const metadataText = '{ "body": { "givenName": "Ada" } }\n';
  const cid = 'bafybeicwrop4q7xvnyjdd5drumbe56sqtm5lbe2ul3c262zt4hgguzdycm';
  post.mockResolvedValue({ data: { content: cid, state: 'queued' } });

  await expect(postPreparedProfileMetadata(metadataText)).resolves.toBe(
    `https://ipfs.2lovelaces.com/cid/${cid}`,
  );
  expect(post).toHaveBeenCalledWith('/dreps/metadata/save', { metadataText });
});

test.each(['failed', 'unpinned', 'gc'])(
  'does not expose a URL for a %s pin',
  async (state) => {
    post.mockResolvedValue({ data: { content: 'cid', state } });
    await expect(postPreparedProfileMetadata('{}')).rejects.toThrow(
      'Metadata hosting failed',
    );
  },
);
