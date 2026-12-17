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

async function login(account) {
  const response = await request('/api/staff/login', {
    method: 'POST', data: { email: `${account}@example.test`, password: process.env.CMS_TEST_PASSWORD },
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

const act = (token, data) => request('/api/app-settings', { method: 'POST', token, data });

async function expectJson(response, status) {
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

test('registered settings require a proposal, scoped publication and independent approval where applicable', { skip: !!process.env.CMS_TEST_EMPTY || !readToken }, async () => {
  const [editor, publisher, operator, approver] = await Promise.all(['editor', 'publisher', 'operator', 'approver'].map(login));
  const after = await current();
  const head = after?.revision ?? 0;
  const proposal = { action: 'edit', basedOn: head, scope: 'preview', reason: 'Reviewed change' };

  for (const bearer of [undefined, 'x'.repeat(48), `${readToken}x`]) {
    assert.equal((await request('/runtime-config/current', { bearer })).status, 401);
  }
  for (const token of [undefined, editor, publisher]) {
    for (const response of [await request('/api/app-settings', { token }), await act(token, proposal)]) {
      assert.ok([401, 403].includes(response.status), `access: ${response.status}`);
    }
  }
  for (const collection of ['runtime-config-revisions', 'runtime-config-proposals']) {
    const response = await request(`/api/${collection}`, { method: 'POST', token: operator, data: { ...proposal, values: {} } });
    assert.ok([401, 403].includes(response.status), `alternate write: ${response.status}`);
  }
  for (const values of [{ RAW_ENV: true }, { 'treasury-drep-turnout': 'false' }, { sitemap: true }, []]) {
    await expectJson(await act(operator, { ...proposal, values }), 400);
  }
  await expectJson(await act(operator, { ...proposal, scope: 'mainnet', values: {} }), 400);
  await expectJson(await act(operator, { ...proposal, reason: '  ', values: {} }), 400);

  const first = await expectJson(await act(operator, { ...proposal, values: { 'treasury-drep-turnout': true } }), 201);
  assert.deepEqual(first.diff, [{ id: 'treasury-drep-turnout', before: null, after: true }]);
  assert.equal(first.highRisk, false);
  assert.equal((await current())?.revision ?? 0, head);
  const publish = (token, id, scope = 'preview') => act(token, { action: 'publish', id, scope });
  await expectJson(await publish(operator, first.id, 'mainnet'), 400);
  const published = await expectJson(await publish(operator, first.id), 201);
  assert.equal(published.revision, head + 1);
  assert.equal(published.publishedBy, 'operator@example.test');

  await expectJson(await act(operator, { ...proposal, values: {} }), 409);
  const high = await expectJson(await act(operator, { ...proposal, basedOn: head + 1, values: { 'claim-mail': false } }), 201);
  assert.equal(high.highRisk, true);
  await expectJson(await publish(operator, high.id), 403);
  const attempts = await Promise.all([publish(approver, high.id), publish(approver, high.id)]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
  const served = await current();
  assert.deepEqual(Object.keys(served).sort(), ['basedOn', 'environment', 'publishedAt', 'reason', 'revision', 'schema', 'values']);
  assert.equal(served.revision, head + 2);
  assert.deepEqual(served.values, { 'claim-mail': false });

  const rollback = await expectJson(await act(operator, { ...proposal, action: 'restore', basedOn: head + 2, revision: head + 1 }), 201);
  assert.equal(rollback.highRisk, true, 'restoring removes a mail pause');
  const restored = await expectJson(await publish(approver, rollback.id), 201);
  assert.equal(restored.revision, head + 3);
  assert.deepEqual((await current()).values, { 'treasury-drep-turnout': true });
  assert.equal(restored.audit.kind, 'restore');
  assert.equal(restored.audit.sourceRevision, head + 1);
  assert.equal(restored.audit.proposedBy, 'operator@example.test');
  assert.equal(restored.publishedBy, 'approver@example.test');
  assert.equal(restored.environment, 'preview');
  assert.ok(Date.parse(restored.createdAt));

  for (const [collection, id] of [['runtime-config-revisions', restored.id], ['runtime-config-proposals', rollback.id]]) {
    for (const method of ['PATCH', 'DELETE']) {
      const response = await request(`/api/${collection}/${id}`, { method, token: operator, data: method === 'PATCH' ? { reason: 'Edited' } : undefined });
      assert.ok([403, 404, 405].includes(response.status), `${collection} ${method}: ${response.status}`);
    }
  }
  assert.equal((await current()).revision, head + 3, 'history is unchanged');

  const state = await expectJson(await request('/api/app-settings', { token: operator }), 200);
  assert.equal(state.propagation, null);
  assert.ok(state.history.some((entry) => entry.revision === restored.revision));
  assert.ok(!JSON.stringify(state).includes(readToken));
});
