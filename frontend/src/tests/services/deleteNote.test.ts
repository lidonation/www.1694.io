import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { deleteNote } from '@/services/requests/deleteNote';
import {
  clearSession,
  startSession,
  sessionGeneration,
} from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const fetcher = vi.fn();
const session = {
  stakeKey: 'stake_owner',
  loginMethod: AuthMethod.HOT_WALLET,
  expiresAt: '2030-01-01T00:00:00.000Z',
};
beforeEach(() => {
  clearSession();
  startSession(session);
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearSession();
});
test('DELETE uses the server session, no identity body, and accepts an empty 204', async () => {
  fetcher.mockResolvedValue(new Response(null, { status: 204 }));
  await expect(deleteNote(7, sessionGeneration())).resolves.toBeUndefined();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toMatch(/\/notes\/7$/);
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    method: 'DELETE',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
  expect(fetcher.mock.calls[0][1].body).toBeUndefined();
});
test.each([0, -1, 1.5, 2147483648])(
  'invalid id %s never leaves the browser',
  async (id) => {
    await expect(deleteNote(id, sessionGeneration())).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  },
);
test('signed-out/stale invocations send nothing', async () => {
  const old = sessionGeneration();
  clearSession();
  startSession(session);
  await expect(deleteNote(7, old)).rejects.toThrow();
  await expect(deleteNote(7, null)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
test.each([200, 401, 403, 404, 500])(
  'status %s is never success',
  async (status) => {
    fetcher.mockResolvedValue(new Response('{}', { status }));
    await expect(deleteNote(7, sessionGeneration())).rejects.toThrow();
    expect(sessionGeneration() === null).toBe(status === 401);
  },
);
test('an old session completion cannot clear drafts or navigate the next wallet', async () => {
  const pending = Promise.withResolvers<Response>();
  fetcher.mockReturnValue(pending.promise);
  const result = deleteNote(7, sessionGeneration());
  clearSession();
  startSession(session);
  pending.resolve(new Response(null, { status: 204 }));
  await expect(result).rejects.toThrow();
});
