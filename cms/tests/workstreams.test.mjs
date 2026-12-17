import assert from 'node:assert/strict';
import { test } from 'node:test';
import bundled from '../src/workstreams/generated/workstreams.en.json' with { type: 'json' };

const base = process.env.CMS_TEST_URL;
const global = '/api/globals/cip-1694-workstreams';
const publicPath = '/workstreams/published';
const previewPath = '/workstreams/preview';

function request(path, { method = 'GET', token, data, headers = {} } = {}) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `JWT ${token}` } : {}),
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'manual',
  });
}

async function login(role) {
  const response = await request('/api/staff/login', { method: 'POST', data: {
    email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD,
  } });
  assert.equal(response.status, 200);
  return { token: (await response.json()).token, cookie: response.headers.get('set-cookie').split(';')[0] };
}

async function deny(promise) {
  const response = await promise;
  assert.ok([401, 403, 404].includes(response.status), `Unexpected ${response.status}: ${response.url}`);
}

const marker = 'Fixture draft <em>is plain text</em>';
const read = (headers) => request(publicPath, { headers });
const update = (token, content, status, draft = false) => request(`${global}?draft=${draft}`, {
  method: 'POST', token, data: { content, ...(status ? { _status: status } : {}) },
});

test('publishing workstreams revalidates only the published projection; preview and history are private', { skip: !!process.env.CMS_TEST_EMPTY }, async () => {
  const [editor, publisher, operator] = await Promise.all(['editor', 'publisher', 'operator'].map(login));
  const first = await read();
  assert.equal(first.status, 200);
  const initialTag = first.headers.get('etag');
  assert.ok(initialTag);
  assert.deepEqual(await first.json(), bundled);
  await deny(request(`${global}?draft=true`));
  await deny(request(`${global}?draft=true`, { token: operator.token }));
  for (const headers of [{}, { Cookie: operator.cookie }]) {
    const response = await request(previewPath, { headers });
    const html = await response.text();
    // The CMS root layout may have started streaming before notFound().
    if (response.status === 200) assert.match(html, /NEXT_HTTP_ERROR_FALLBACK;404/);
    else assert.equal(response.status, 404);
    assert.doesNotMatch(html, /Saved CMS content|Interim Constitution/);
  }

  const edit = structuredClone(bundled);
  edit.sections[0].items[0].detail = marker;
  await deny(update(editor.token, edit));
  await deny(update(editor.token, edit, 'published', true));
  await deny(update(editor.token, edit, 'draft'));
  const invalid = structuredClone(edit);
  invalid.sections[0].items[0].source[0].url = 'http://example.test/';
  assert.equal((await update(editor.token, invalid, 'draft', true)).status, 400);
  assert.equal((await update(publisher.token, invalid, 'published')).status, 400);
  const rewrittenCarrier = structuredClone(edit);
  rewrittenCarrier.sections[0].items[0].group = { name: 'New carrier identity', address: 'https://example.test/' };
  assert.equal((await update(editor.token, rewrittenCarrier, 'draft', true)).status, 400);
  const saved = await update(editor.token, edit, 'draft', true);
  assert.equal(saved.status, 200, await saved.text());
  assert.equal((await read({ 'if-none-match': initialTag })).status, 304);
  assert.deepEqual(await (await request(`${publicPath}?draft=true`)).json(), bundled);

  const preview = await request(previewPath, { headers: { Cookie: editor.cookie } });
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('cache-control'), /no-store/);
  assert.match(await preview.text(), /Fixture draft &lt;em&gt;is plain text&lt;\/em&gt;/);
  assert.equal((await request(previewPath, { headers: { Cookie: publisher.cookie } })).status, 200);

  const versions = async () => {
    const response = await request(`${global}/versions`, { token: publisher.token });
    assert.equal(response.status, 200);
    return (await response.json()).docs;
  };
  await deny(request(`${global}/versions`, { token: editor.token }));
  const [initial] = await versions();
  assert.equal(initial.version._status, 'published');
  await deny(request(`${global}/versions/${initial.id}`, { token: editor.token, method: 'POST' }));
  const published = await update(publisher.token, edit, 'published');
  assert.equal(published.status, 200, await published.text());
  const current = await read({ 'if-none-match': initialTag });
  assert.equal(current.status, 200);
  const updatedTag = current.headers.get('etag');
  assert.notEqual(updatedTag, initialTag);
  assert.deepEqual(await current.json(), edit);
  assert.equal((await read({ 'if-none-match': updatedTag })).status, 304);
  const restored = await request(`${global}/versions/${initial.id}`, { token: publisher.token, method: 'POST' });
  assert.equal(restored.status, 200, await restored.text());
  const prior = await read({ 'if-none-match': updatedTag });
  assert.equal(prior.status, 200);
  assert.deepEqual(await prior.json(), bundled);
});
