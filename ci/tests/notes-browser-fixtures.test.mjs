import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { createGlobalNotesFixture } from '../../frontend/scripts/global-notes-fixture.mjs';
import { createNoteDeleteFixture } from '../../frontend/scripts/note-delete-fixture.mjs';

test('notes fixtures preserve pagination and delete failure/retry state without taking other routes', async () => {
  const global = createGlobalNotesFixture();
  const deletion = createNoteDeleteFixture('fixture-drep');
  const server = createServer((req, res) => {
    if (global(req, res)) return;
    if (deletion(req, res)) return;
    res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path, init) => fetch(base + path, init);
  try {
    assert.equal((await get('/notes/drep/7')).status, 404);
    await get('/__global-notes-fixture?mode=public');
    const page = await (await get('/notes/all?page=2')).json();
    assert.equal(page.notes.length, 10);
    assert.equal(page.notes[0].id, 20);
    assert.equal(page.hasMore, false);
    await get('/__note-delete-reset?failures=1', { method: 'POST' });
    assert.equal((await get('/notes/all?page=1')).status, 404);
    const owner = await (await get('/notes/drep/7', { headers: { 'x-note-delete-reader': 'owner' } })).json();
    assert.equal(owner.total, 3);
    assert.equal((await get('/notes/7', { method: 'DELETE' })).status, 503);
    assert.deepEqual(await (await get('/__note-delete-state')).json(), { deleted: false, deletes: 1 });
    assert.equal((await get('/notes/7', { method: 'DELETE' })).status, 204);
    assert.equal((await get('/notes/7/single')).status, 404);
    assert.deepEqual(await (await get('/__note-delete-state')).json(), { deleted: true, deletes: 2 });
    const remaining = await (await get('/notes/drep/7', { headers: { 'x-note-delete-reader': 'owner' } })).json();
    assert.equal(remaining.total, 2);
    assert.deepEqual(remaining.sharingCounts, { everyone: 0, delegators: 1, myself: 1 });
    assert.equal((await get('/unrelated')).status, 404);
    const unrelatedPreflight = await get('/unrelated', { method: 'OPTIONS' });
    assert.equal(unrelatedPreflight.status, 404);
    assert.equal(unrelatedPreflight.headers.get('access-control-allow-origin'), null);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
