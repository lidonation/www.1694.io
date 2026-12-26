import { describe, expect, test } from 'vitest';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded from api.1694.io on 26 December 2026.
import recorded from './fixtures/noteResponses.json';
import { run, siteUrl } from './runRecorded';

const [row] = recorded.list.notes;
const author = recorded.note.author.voterId;
const authorRoute = `dreps/${author}/voter`;
const profile = {
  given_name: 'lidonation',
  unverified_name: null,
  metadataStatus: null,
};
const get = (
  change: Record<string, unknown> = {},
  more: Record<string, unknown> = {},
) =>
  run(
    'get_note',
    { id: 1 },
    {
      'notes/1/single': { ...recorded.note, ...change },
      [authorRoute]: profile,
      ...more,
    },
  );
const long = '"\\\n\u0001'.repeat(100);

describe('list_notes', () => {
  test('gives the author, the dates and the number of responses', async () => {
    const { result } = await run(
      'list_notes',
      {},
      { 'notes/all': recorded.list },
    );
    expect(result).toEqual({
      url: `${siteUrl}/dreps/notes`,
      total: 1,
      page: 1,
      pages: 1,
      notes: [
        {
          id: 1,
          title: 'Back on the pony',
          author: { id: author, name: 'lidonation', verified: true },
          publishedOn: '2026-12-22',
          responses: 0,
        },
      ],
    });
  });

  test('takes its page from the longer page of the API', async () => {
    const notes = Array.from({ length: 10 }, (_none, at) => ({
      ...row,
      id: at + 11,
    }));
    const { result, requests } = await run(
      'list_notes',
      { page: 4 },
      { 'notes/all': { ...recorded.list, total: 23, notes } },
    );
    expect(requests).toEqual([{ path: 'notes/all', query: { page: 2 } }]);
    expect(result).toMatchObject({ total: 23, page: 4, pages: 5 });
    expect(result?.notes).toMatchObject(
      [16, 17, 18, 19, 20].map((id) => ({ id })),
    );
  });

  test('does not pass an ID off as a name', async () => {
    const nameless = { ...row, author: { ...row.author, displayName: author } };
    const { result } = await run(
      'list_notes',
      {},
      { 'notes/all': { ...recorded.list, notes: [nameless] } },
    );
    expect(result?.notes).toMatchObject([
      { author: { id: author, name: null } },
    ]);
  });

  test.each(['delegators', 'myself'])(
    'gives nothing when the answer holds a note for %s',
    async (sharing) => {
      const { outcome } = await run(
        'list_notes',
        {},
        {
          'notes/all': { ...recorded.list, notes: [row, { ...row, sharing }] },
        },
      );
      expect(outcome).toMatchObject({
        status: 'error',
        error: { code: 'malformed_response' },
      });
    },
  );

  test('fits a full page of long titles and names', async () => {
    const notes = Array.from({ length: 10 }, () => ({
      ...row,
      id: 2_147_483_647,
      title: long,
      editedAt: row.createdAt,
      responseCount: 123_456,
      author: { ...row.author, displayName: long },
    }));
    const { result } = await run(
      'list_notes',
      { page: 9999 },
      { 'notes/all': { ...recorded.list, total: 99_999, notes } },
    );
    expect(result?.notes).toHaveLength(5);
  });

  test('tells an empty list from a failed read', async () => {
    const none = { ...recorded.list, total: 0, notes: [] };
    const empty = await run('list_notes', {}, { 'notes/all': none });
    expect(empty.result).toMatchObject({ total: 0, pages: 0, notes: [] });
    const failed = await run('list_notes', {});
    expect(failed.outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });
});

describe('get_note', () => {
  test('gives the whole text of a short note and who wrote it', async () => {
    const { result } = await get();
    expect(result).toEqual({
      url: `${siteUrl}/dreps/${author}/notes/1`,
      id: 1,
      title: 'Back on the pony',
      author: { id: author, name: 'lidonation', verified: true },
      publishedOn: '2026-12-22',
      text: { text: recorded.note.content.trim(), cut: false },
    });
  });

  test('cuts a long text to what the result has room for', async () => {
    const { result } = await get({
      title: long,
      content: long.repeat(20),
      editedAt: recorded.note.createdAt,
    });
    expect(result?.text).toMatchObject({ cut: true });
    const length = JSON.stringify(result).length;
    expect(length).toBeLessThanOrEqual(MAX_RESULT_CHARACTERS);
    expect(length).toBeGreaterThan(MAX_RESULT_CHARACTERS - 10);
  });

  // What the API answers to the owner: the tool must not depend on being
  // signed out to keep these back.
  test.each(['delegators', 'myself'])(
    'does not give a note for %s, not even to its owner',
    async (visibility) => {
      const { outcome, requests } = await get({ visibility });
      expect(outcome).toEqual({ status: 'not_found' });
      expect(requests).toHaveLength(1);
    },
  );

  test('answers the same for a note it may only know about', async () => {
    const { outcome } = await run(
      'get_note',
      { id: 1 },
      {
        'notes/1/single': {
          status: 'for_delegators',
          author: recorded.note.author,
          delegationCheckFailed: false,
        },
      },
    );
    expect(outcome).toEqual({ status: 'not_found' });
  });

  test('marks a name that does not match the chain', async () => {
    const { result } = await get(
      {},
      {
        [authorRoute]: { given_name: null, unverified_name: 'Somebody' },
      },
    );
    expect(result?.author).toEqual({
      id: author,
      name: 'Somebody',
      verified: false,
    });
  });

  test('gives the note when its author could not be read, and says so', async () => {
    const { result } = await get({}, { [authorRoute]: undefined });
    expect(result).toMatchObject({
      author: { id: author, name: null },
      unavailable: ['author.name'],
    });
  });

  test('fails when the note could not be read', async () => {
    const { outcome } = await get(
      {},
      { 'notes/1/single': new ToolError('unavailable', 30) },
    );
    expect(outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable', retryAfterSeconds: 30 },
    });
  });
});
