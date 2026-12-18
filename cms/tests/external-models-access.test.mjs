import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.CMS_TEST_URL;
assert.ok(base, 'Start an isolated migrated CMS and set CMS_TEST_URL');

const request = (path, { method = 'GET', token } = {}) => fetch(`${base}${path}`, {
  method, headers: token ? { Authorization: `JWT ${token}` } : {}, redirect: 'manual',
});

async function login(role) {
  const response = await fetch(`${base}/api/staff/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD }),
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

const paths = ['/api/external-models', '/api/external-models/chain/tip', '/api/external-models/offchain/sources'];

test('external model views are for Operators only and read-only', { skip: !!process.env.CMS_TEST_EMPTY }, async () => {
  const [editor, publisher, operator] = await Promise.all(['editor', 'publisher', 'operator'].map(login));
  for (const path of paths) {
    assert.equal((await request(path)).status, 401, path);
    for (const token of [editor, publisher]) assert.equal((await request(path, { token })).status, 403, path);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal((await request(path, { method, token: operator })).status, 405, `${method} ${path}`);
    }
  }

  const catalog = await request('/api/external-models', { token: operator });
  assert.equal(catalog.status, 200);
  assert.match(catalog.headers.get('cache-control'), /no-store/);
  const { chain, offchain } = await catalog.json();
  assert.equal(chain.network, 'preview');
  assert.ok(offchain.views.includes('sources'));

  const tip = await request('/api/external-models/chain/tip', { token: operator });
  assert.equal(tip.status, 200);
  const answer = await tip.json();
  assert.equal(answer.freshness, 'current');
  assert.equal(answer.epoch, 1200);

  const down = await request('/api/external-models/chain/proposals', { token: operator });
  assert.equal(down.status, 503);
  const failure = await down.json();
  assert.equal(failure.code, 'gateway_unavailable');
  assert.equal(failure.data, undefined);

  const escape = await request(`/api/external-models/chain/proposal-tally?tx=${encodeURIComponent('../../admin')}&index=0`, { token: operator });
  assert.equal(escape.status, 400);

  const sources = await request('/api/external-models/offchain/sources?sort=group_slug', { token: operator });
  assert.equal(sources.status, 200);
  const rows = (await sources.json()).data;
  assert.deepEqual(rows.map(({ group_slug, cycle_slug }) => [group_slug, cycle_slug]), [['catalyst', 'f14']]);
  assert.ok(!('etags' in rows[0]));
  assert.equal((await request('/api/external-models/offchain/sources?sort=etags', { token: operator })).status, 400);
  assert.equal((await request('/api/external-models/offchain/funding_cycles', { token: operator })).status, 400);
});
