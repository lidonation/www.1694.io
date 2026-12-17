import assert from 'node:assert/strict';
import { test } from 'node:test';

const base = process.env.CMS_TEST_URL;
assert.ok(base, 'Start an isolated migrated CMS and set CMS_TEST_URL');

async function request(path, { method = 'GET', token, data } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `JWT ${token}` } : {}),
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'manual',
  });
  return response;
}

async function login(role) {
  const response = await request('/api/staff/login', {
    method: 'POST', data: { email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD },
  });
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

const denied = async (path, options) => {
  const response = await request(path, options);
  assert.ok([401, 403, 404].includes(response.status), `${options?.method ?? 'GET'} ${path}: ${response.status}`);
};

const write = (path, token, data, method = 'POST') => request(`/api/${path}`, { method, token, data });

test('closed bootstrap works even before account provisioning', { skip: !process.env.CMS_TEST_EMPTY }, async () => {
  await denied('/api/staff/register-first-user', {
    method: 'POST', data: { email: 'unknown@example.test', password: 'unused-password', role: 'operator' },
  });
});

test('CMS isolates editorial drafts, publication, operator records, history and accounts', { skip: !!process.env.CMS_TEST_EMPTY }, async () => {
  const [editor, publisher, operator] = await Promise.all(['editor', 'publisher', 'operator'].map(login));
  const slug = `test-${Date.now()}`;
  const content = { slug, title: 'Reviewed title', body: 'Reviewed body' };
  const admin = await request('/admin');
  if (admin.status === 307) assert.match(admin.headers.get('location'), /\/admin\/login/);
  else {
    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /NEXT_REDIRECT;replace;\/admin\/login;/);
  }
  assert.equal((await request('/admin/login')).status, 200);
  const loginResponse = await request('/api/staff/login', {
    method: 'POST', data: { email: 'editor@example.test', password: process.env.CMS_TEST_PASSWORD },
  });
  const signedIn = await fetch(`${base}/admin`, { headers: { Cookie: loginResponse.headers.get('set-cookie').split(';')[0] } });
  assert.equal(signedIn.status, 200);
  assert.equal(new URL(signedIn.url).pathname, '/admin');
  const dashboard = await signedIn.text();
  assert.match(dashboard, /Editorial Drafts/);
  assert.doesNotMatch(dashboard, /NEXT_REDIRECT;replace;\/admin\/login;/);

  await denied('/api/editorial-drafts');
  await denied('/api/editorial-drafts', { token: operator });
  await denied('/api/publications', { method: 'POST', token: editor, data: content });
  await denied('/api/publications/versions', { token: editor });
  await denied('/api/operations-settings', { token: editor });
  await denied('/api/operations-settings', { method: 'POST', token: publisher, data: { handoffNote: 'other' } });
  await denied('/api/editorial-drafts', { method: 'POST', token: operator, data: content });
  await denied('/api/staff', { method: 'POST', token: editor, data: { role: 'publisher' } });
  for (const token of [editor, publisher, operator]) {
    await denied('/api/staff/unlock', { method: 'POST', token, data: { email: 'operator@example.test' } });
  }
  const me = await (await request('/api/staff/me', { token: editor })).json();
  await denied(`/api/staff/${me.user.id}`, { method: 'PATCH', token: editor, data: { role: 'operator' } });
  for (const resource of ['votes', 'tallies', 'signing', 'certified-results', 'graphql', 'payload-locked-documents']) await denied(`/api/${resource}`);

  assert.equal((await write('editorial-drafts', editor, { ...content, title: 'Draft title' })).status, 201);
  assert.equal((await request(`/published/${slug}`)).status, 404);
  const publication = await write('publications', publisher, { ...content, editorialNote: 'Private review note' });
  assert.equal(publication.status, 201);
  const { doc } = await publication.json();
  await denied(`/api/publications/${doc.id}`);
  await denied(`/api/publications/${doc.id}`, { method: 'PATCH', token: editor, data: { title: 'Denied' } });
  await denied(`/api/publications?where[id][equals]=${doc.id}`, { method: 'PATCH', token: editor, data: { title: 'Denied' } });
  await denied(`/api/publications/${doc.id}`, { method: 'DELETE', token: operator });
  const projected = await request(`/published/${slug}?depth=10&draft=true`);
  assert.equal(projected.status, 200);
  assert.deepEqual(await projected.json(), content);
  assert.match(projected.headers.get('cache-control'), /no-store/);
  const settings = await write('operations-settings', operator, { handoffNote: 'private value' });
  assert.equal(settings.status, 201);
  const settingId = (await settings.json()).doc.id;
  assert.equal((await write(`operations-settings/${settingId}`, operator, { handoffNote: 'changed private value' }, 'PATCH')).status, 200);
  await denied('/api/operations-settings/versions');
  const history = await (await request('/api/operations-settings/versions', { token: operator })).json();
  assert.ok(history.docs.some(({ version }) => version.handoffNote === 'private value'));
  if (process.env.CMS_TEST_SLUG_FILE) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.CMS_TEST_SLUG_FILE, slug);
  }
});
