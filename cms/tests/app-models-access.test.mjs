import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const base = process.env.CMS_TEST_URL;
assert.ok(base, 'Start an isolated migrated CMS and set CMS_TEST_URL');
const { appModels } = await tsImport('../src/app-models/registry.ts', import.meta.url);
const skip = !!process.env.CMS_TEST_EMPTY;

const request = (path, { token, ...options } = {}) => fetch(`${base}${path}`, {
  ...options, headers: { ...options.headers, ...token ? { Authorization: `JWT ${token}` } : {} }, redirect: 'manual',
});
async function login(role) {
  const response = await request('/api/staff/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD }),
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
}
const query = (params) => new URLSearchParams(params).toString();

test('operators can list and open every app model', { skip }, async () => {
  const token = await login('operator');
  for (const { slug } of appModels) {
    const response = await request(`/api/${slug}?limit=5`, { token });
    const body = await response.text();
    assert.equal(response.status, 200, `${slug}: ${body}`);
    for (const { id } of JSON.parse(body).docs)
      assert.equal((await request(`/api/${slug}/${encodeURIComponent(id)}`, { token })).status, 200, `${slug}/${id}`);
  }
});

test('app models filter, sort, page and withhold columns', { skip }, async () => {
  const token = await login('operator');
  const read = async (path) => (await request(path, { token })).json();
  const page = await read(`/api/app-entities?${query({ sort: '-slug', limit: 2, page: 2 })}`);
  assert.deepEqual(page.docs.map(({ slug }) => slug), ['first-entity']);
  assert.equal(page.totalDocs, 3);
  const literal = await read(`/api/app-entities?${query({ 'where[slug][like]': 'second_' })}`);
  assert.deepEqual(literal.docs.map(({ id }) => id), ['e-2']);
  const { docs: [note] } = await read(`/api/app-note?${query({ 'where[createdAt][less_than]': '2026-01-02T03:04:06Z' })}`);
  assert.equal(new Date(note.createdAt).toISOString(), '2026-01-02T03:04:05.000Z');
  assert.doesNotMatch(JSON.stringify(note), /private-/);
  const { docs: [cycle] } = await read('/api/app-funding-cycles');
  assert.equal(cycle.start_date, '2026-03-01');
  assert.equal((await read(`/api/app-reaction?${query({ 'where[type][equals]': 'like' })}`)).totalDocs, 1);
  assert.equal((await request(`/api/app-reaction?${query({ 'where[commentId][equals]': 'x' })}`, { token })).status, 400);
  assert.equal((await request('/api/app-reaction/not-a-number', { token })).status, 400);
  for (const [sort, ids] of [['id', ['1', '2', '10']], ['-id', ['10', '2', '1']], ['-recordId', ['10', '2', '1']]])
    assert.deepEqual((await read(`/api/app-reaction?${query({ sort })}`)).docs.map(({ id }) => id), ids, sort);
  assert.deepEqual((await read(`/api/app-reaction?${query({ 'where[id][not_like]': '1' })}`)).docs.map(({ id }) => id), ['2']);
});

test('no request loads a whole app table', { skip }, async () => {
  const token = await login('operator');
  for (const params of [{ limit: 0 }, { pagination: false }, { limit: 5000 }]) {
    const page = await (await request(`/api/app-upload-event?${query(params)}`, { token })).json();
    assert.deepEqual([page.docs.length, page.totalDocs, page.totalPages, page.hasNextPage], [1000, 1001, 2, true], query(params));
  }
});

test('app models are Operator-only and read-only', { skip }, async () => {
  const [editor, publisher, operator] = await Promise.all(['editor', 'publisher', 'operator'].map(login));
  for (const token of [undefined, editor, publisher]) assert.equal((await request('/api/app-entities', { token })).status, 403);
  const body = JSON.stringify({ slug: 'changed' });
  for (const [method, path] of [['POST', ''], ['PATCH', '/e-1'], ['DELETE', '/e-1'], ['PATCH', '?where[slug][exists]=true'], ['DELETE', '?where[slug][exists]=true']]) {
    const response = await request(`/api/app-entities${path}`, { method, token: operator, body, headers: { 'Content-Type': 'application/json' } });
    assert.ok([403, 405].includes(response.status), `${method} ${path}: ${response.status}`);
  }
});

test('the admin renders app model lists and documents', { skip }, async () => {
  const token = await login('operator');
  const cookie = { Cookie: `1694-cms-preview-token=${token}` };
  for (const path of ['/collections/app-entities', '/collections/app-entities/e-1', '/collections/app-entity-groups', '/collections/app-voting-center-note-quota']) {
    const response = await request(path, { headers: cookie });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /app-entit|app-voting/, path);
  }
});
