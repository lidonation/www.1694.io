import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  addNoteResponse,
  removeNoteResponse,
  setNoteReaction,
  getNoteResponses,
  InteractionError,
} from '@/services/requests/noteInteractions';
import {
  clearSession,
  startSession,
  sessionGeneration,
} from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';
const fetcher = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetcher);
  clearSession();
  startSession({
    stakeKey: 'stake_reader',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });
  fetcher.mockReset().mockImplementation(async () => new Response('{}'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearSession();
});
test('all write bodies carry only route data and source, never identity or roots', async () => {
  await addNoteResponse(8, 'note', '**hello**');
  await removeNoteResponse({ id: 12, parentId: 8, parentEntity: 'note' });
  await removeNoteResponse({ id: 13, parentId: 12, parentEntity: 'comment' });
  await setNoteReaction(8, 'note', 'like', true);
  await setNoteReaction(12, 'comment', 'like', false);
  expect(
    fetcher.mock.calls.map(([, options]) => JSON.parse(options.body)),
  ).toEqual([
    { comment: '**hello**' },
    { id: 12 },
    { id: 13 },
    { parentId: 8, parentEntity: 'note', type: 'like' },
    { parentId: 12, parentEntity: 'comment', type: 'like' },
  ]);
  for (const [, options] of fetcher.mock.calls)
    expect(options).toMatchObject({
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
    });
});
test('401 ends only the captured live session; 413 is preserved for composer recovery', async () => {
  fetcher.mockResolvedValueOnce(new Response('{}', { status: 413 }));
  await expect(addNoteResponse(8, 'note', 'long')).rejects.toMatchObject({
    status: 413,
  });
  fetcher.mockResolvedValueOnce(new Response('{}', { status: 401 }));
  await expect(addNoteResponse(8, 'note', 'text')).rejects.toBeInstanceOf(
    InteractionError,
  );
  expect(sessionGeneration()).toBeNull();
});
test('anonymous reads omit credentials; malformed pages fail closed', async () => {
  clearSession();
  fetcher.mockResolvedValueOnce(
    new Response(JSON.stringify({ comments: [], total: 0, nextOffset: null })),
  );
  await expect(getNoteResponses(8, 0)).resolves.toEqual({
    comments: [],
    total: 0,
    nextOffset: null,
  });
  expect(fetcher.mock.calls[0][1].credentials).toBe('omit');
  fetcher.mockResolvedValueOnce(
    new Response(JSON.stringify({ comments: [], total: -1, nextOffset: 0 })),
  );
  await expect(getNoteResponses(8, 0)).rejects.toThrow();
});
test('stale requests cannot complete into the next wallet and anonymous writes are refused', async () => {
  const pending = Promise.withResolvers<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  const write = addNoteResponse(8, 'note', 'old');
  clearSession();
  pending.resolve(new Response('{}'));
  await expect(write).rejects.toMatchObject({ status: 409 });
  await expect(addNoteResponse(8, 'note', 'new')).rejects.toMatchObject({
    status: 401,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test('removal targets the own stored parent of the response, so replies are removable', async () => {
  await removeNoteResponse({ id: 13, parentId: 12, parentEntity: 'comment' });
  await removeNoteResponse({ id: 12, parentId: 8, parentEntity: 'note' });
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    expect.stringMatching(/\/comments\/12\/comment\/remove$/),
    expect.stringMatching(/\/comments\/8\/note\/remove$/),
  ]);
});
