import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startArchiveFixture } from '../browser-archive.mjs';

const fixture = JSON.parse(await readFile(new URL('../../frontend/cypress/fixtures/governance-action-route.json', import.meta.url)));

test('archive supports isolated action detail status, stale, delay and reset controls', async () => {
  const archive = await startArchiveFixture('http://127.0.0.1:0');
  const read = (path) => fetch(archive.origin + path);
  const configure = (body) => fetch(archive.origin + '/__action-page-fixture', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const path = `/governance-actions/${fixture.record.id}`;
  try {
    assert.equal((await configure({ status: 500 })).status, 204);
    assert.equal((await read(path)).status, 500);
    assert.equal((await read(`/governance-actions/${fixture.unknownId}`)).status, 404);
    assert.equal((await read(`/governance-actions/${fixture.unavailableId}`)).status, 503);
    assert.equal((await read('/governance-actions')).status, 200);
    assert.equal((await read('/actions-proposals/20')).status, 200);
    assert.equal((await configure({ stale: true, delay: 100 })).status, 204);
    const started = Date.now();
    const stale = await (await read(path)).json();
    assert.ok(Date.now() - started >= 90);
    assert.equal(stale.stale, true);
    assert.equal(stale.epoch, 668);
    assert.equal(stale.id, fixture.record.id);
    assert.equal((await configure({ stale: null })).status, 204);
    const unknownFreshness = await (await read(path)).json();
    assert.equal(unknownFreshness.stale, null);
    assert.equal(unknownFreshness.epoch, 668);
    assert.equal((await configure({ delay: -1 })).status, 400);
    assert.equal((await configure({ status: 201 })).status, 400);
    assert.equal((await configure({ stale: 'yes' })).status, 400);
    assert.equal((await configure({})).status, 204);
    const fresh = await (await read(path)).json();
    assert.equal(fresh.stale, false);
    assert.equal(fresh.epoch, 670);
    assert.equal((await configure({ longText: 'yes' })).status, 400);
    const votes = `/proposals/${fixture.record.id}/votes?body=dreps&pageSize=300`;
    const rationales = async () =>
      (await (await read(votes)).json()).items.filter((row) => row.rationale).length;
    const short = await rationales();
    assert.equal((await configure({ longText: true })).status, 204);
    assert.match((await (await read(path)).json()).anchor.rationale, /The very last words\.$/);
    assert.equal(await rationales(), 30);
    assert.equal((await configure({})).status, 204);
    assert.equal(await rationales(), short);
    const malformed = await fetch(archive.origin + '/__action-page-fixture', { method: 'POST', body: '{' });
    assert.equal(malformed.status, 400);
    assert.equal((await read(path)).status, 200);
  } finally {
    await archive.close();
  }
});
