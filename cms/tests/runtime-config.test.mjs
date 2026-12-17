import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.CMS_TEST_URL;
const readToken = process.env.RUNTIME_CONFIG_READ_TOKEN;
assert.ok(base, 'Start an isolated migrated CMS and set CMS_TEST_URL');

async function request(path, { method = 'GET', token, bearer, data } = {}) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `JWT ${token}` } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'manual',
  });
}

async function login(role) {
  const response = await request('/api/staff/login', {
    method: 'POST', data: { email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD },
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

const current = async () => {
  const response = await request('/runtime-config/current', { bearer: readToken });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  return (await response.json()).current;
};

const publish = (token, data) => request('/api/runtime-config-revisions', { method: 'POST', token, data });

test('runtime settings revisions are operator-only, validated, append-only and served by token', { skip: !!process.env.CMS_TEST_EMPTY || !readToken }, async () => {
  const [editor, publisher, operator] = await Promise.all(['editor', 'publisher', 'operator'].map(login));

  for (const bearer of [undefined, 'x'.repeat(48), `${readToken}x`]) {
    assert.equal((await request('/runtime-config/current', { bearer })).status, 401);
  }
  const before = await current();
  const head = before?.revision ?? 0;

  for (const token of [undefined, editor, publisher]) {
    const read = await request('/api/runtime-config-revisions', { token });
    assert.ok([401, 403].includes(read.status), `read: ${read.status}`);
    const write = await publish(token, { basedOn: head, reason: 'Denied', values: {} });
    assert.ok([401, 403].includes(write.status), `write: ${write.status}`);
  }

  for (const values of [{ RAW_ENV: true }, { 'treasury-drep-turnout': 'false' }, { sitemap: true }, []]) {
    const response = await publish(operator, { basedOn: head, reason: 'Invalid', values });
    assert.equal(response.status, 400, JSON.stringify(values));
  }
  assert.equal((await publish(operator, { basedOn: head, reason: '   ', values: {} })).status, 400);

  const first = await publish(operator, {
    basedOn: head, reason: 'Pause claim mail for maintenance', values: { 'claim-mail': false, 'treasury-drep-turnout': true },
    revision: 999, environment: 'mainnet', publishedBy: 'someone-else@example.test',
  });
  assert.equal(first.status, 201);
  const { doc } = await first.json();
  assert.equal(doc.revision, head + 1);
  assert.equal(doc.environment, 'preview');
  assert.equal(doc.publishedBy, 'operator@example.test');

  const served = await current();
  assert.deepEqual(Object.keys(served).sort(), ['basedOn', 'environment', 'publishedAt', 'reason', 'revision', 'schema', 'values']);
  assert.deepEqual(served, {
    schema: 1, environment: 'preview', revision: head + 1, basedOn: head,
    publishedAt: new Date(doc.createdAt).toISOString(), reason: 'Pause claim mail for maintenance',
    values: { 'claim-mail': false, 'treasury-drep-turnout': true },
  });

  assert.equal((await publish(operator, { basedOn: head, reason: 'Stale edit', values: {} })).status, 409);

  const racing = await Promise.all([1, 2, 3].map((n) =>
    publish(operator, { basedOn: head + 1, reason: `Concurrent ${n}`, values: { 'claim-mail': n === 1 } })));
  assert.equal(racing.filter((response) => response.status === 201).length, 1, racing.map((r) => r.status).join(','));
  assert.equal((await current()).revision, head + 2);

  for (const method of ['PATCH', 'DELETE']) {
    const response = await request(`/api/runtime-config-revisions/${doc.id}`, { method, token: operator, data: method === 'PATCH' ? { reason: 'Edited' } : undefined });
    assert.ok([403, 404, 405].includes(response.status), `${method}: ${response.status}`);
  }

  const rollback = await publish(operator, { basedOn: head + 2, reason: `Roll back to revision ${head + 1}`, values: served.values });
  assert.equal(rollback.status, 201);
  const restored = await current();
  assert.equal(restored.revision, head + 3);
  assert.deepEqual(restored.values, served.values);

  const history = await (await request('/api/runtime-config-revisions?sort=revision&limit=100', { token: operator })).json();
  assert.deepEqual(history.docs.map(({ revision }) => revision).slice(-3), [head + 1, head + 2, head + 3]);
});
