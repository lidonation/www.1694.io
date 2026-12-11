import { beforeEach, expect, test, vi } from 'vitest';
import { uploadProposalCommentImage } from '@/services/requests/uploadProposalCommentImage';
import { startSession, clearSession } from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  clearSession();
  startSession({
    sessionId: 'session',
    stakeKey: 'reader',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    role: 'holder',
    method: AuthMethod.HOT_WALLET,
  } as never);
});
test('uses the scoped comment route and only attachment multipart body, no identity', async () => {
  fetchMock.mockResolvedValue(new Response('{}', { status: 429 }));
  const file = new File(['x'], 'image.png', { type: 'image/png' });
  expect(
    await uploadProposalCommentImage('5', file, new AbortController().signal),
  ).toEqual({ kind: 'quota' });
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toContain('/actions-proposals/5/comments/images');
  expect([...options.body.keys()]).toEqual(['attachment']);
  expect(options.credentials).toBe('include');
});
