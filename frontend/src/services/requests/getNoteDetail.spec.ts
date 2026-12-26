import { afterEach, expect, test, vi } from 'vitest';
import { getNoteDetail, type NoteDetail } from './getNoteDetail';
import {
  startSession,
  clearSession,
  sessionGeneration,
} from '@/auth/sessionState';
import { AuthMethod } from '../../../types/auth';

const author = { drepId: 7, voterId: 'drep1author' };
const readable = {
  id: 8,
  author,
  title: 'Secret title',
  content: 'Secret text',
  visibility: 'everyone',
  createdAt: '2026-11-20T00:00:00.000Z',
  publishedAt: '2026-11-21T00:00:00.000Z',
  editedAt: null,
  tag: ['Governance'],
  links: [],
  uploads: [],
};
const fetcher = vi.fn();
vi.stubGlobal('fetch', fetcher);
afterEach(() => {
  fetcher.mockReset();
  clearSession();
});
const answer = (value: unknown, status = 200) =>
  fetcher.mockResolvedValue(new Response(JSON.stringify(value), { status }));
const read = () => getNoteDetail('8', 7, 'omit', new AbortController().signal);

test('readable note projects a validated data contract, without private relations', async () => {
  answer({
    ...readable,
    comments: [{ comments: [{ comments: [] }] }, {}],
    reactions: [],
    authorStakeKey: 'secret',
  });
  expect(await read()).toEqual({
    status: 'readable',
    note: { ...readable, responseCount: 3 },
  });
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  });
});
test('a title is read without the spaces around it', async () => {
  answer({ ...readable, title: ' Secret title ' });
  expect(await read()).toMatchObject({ note: { title: 'Secret title' } });
});
test('restricted envelope retains author only even when a server accidentally adds content', async () => {
  answer({
    status: 'for_delegators',
    author,
    title: 'Secret title',
    content: 'Secret text',
  });
  expect(await read()).toEqual({ status: 'for_delegators', author });
});
test('wrong-author content and forbidden/private/deleted/unknown are uniformly unavailable', async () => {
  answer({ ...readable, author: { ...author, drepId: 9 } });
  expect(await read()).toEqual({ status: 'unavailable' });
  for (const status of [403, 404]) {
    answer({ message: 'do not retain this' }, status);
    expect(await read()).toEqual({ status: 'unavailable' });
  }
});
test('anonymous requests fail closed if the API sends readable restricted data', async () => {
  for (const visibility of ['delegators', 'myself']) {
    answer({ ...readable, visibility });
    expect(await read()).toEqual({ status: 'failed' });
  }
});
test('authenticated read trusts API authorization, not wallet-supplied permissions', async () => {
  answer({ ...readable, visibility: 'myself' });
  const result: NoteDetail = await getNoteDetail(
    '8',
    7,
    'include',
    new AbortController().signal,
  );
  expect(result.status).toBe('readable');
  expect(fetcher.mock.calls[0][0]).not.toMatch(/stake|owner|delegat/);
});
test('invalid IDs never make a request; failures never retain error payloads', async () => {
  for (const id of ['0', '-1', '2147483648', '8/title', 'NaN']) {
    expect(
      await getNoteDetail(id, 7, 'omit', new AbortController().signal),
    ).toEqual({ status: 'unavailable' });
  }
  expect(fetcher).not.toHaveBeenCalled();
  answer({ title: 'Secret title' }, 503);
  expect(await read()).toEqual({ status: 'failed' });
  answer({ ...readable, content: null });
  expect(await read()).toEqual({ status: 'failed' });
});

test('401 expires only the session that sent the request, never a newer login', async () => {
  const session = {
    stakeKey: 'owner',
    loginMethod: AuthMethod.HOT_WALLET,
    expiresAt: '2030-01-01T00:00:00.000Z',
  };
  startSession(session);
  answer({}, 401);
  await getNoteDetail('8', 7, 'include', new AbortController().signal);
  expect(sessionGeneration()).toBeNull();
  startSession(session);
  const old = Promise.withResolvers<Response>();
  fetcher.mockReturnValueOnce(old.promise);
  const request = getNoteDetail(
    '8',
    7,
    'include',
    new AbortController().signal,
  );
  const newer = startSession(session);
  old.resolve(new Response('{}', { status: 401 }));
  await request;
  expect(sessionGeneration()).toBe(newer);
});
