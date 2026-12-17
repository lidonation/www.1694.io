import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const preview = process.env.CMS_TEST_URL;
const restore = process.env.CMS_TEST_RESTORE_URL;
const slug = await readFile(process.env.CMS_TEST_SLUG_FILE, 'utf8');
async function login(base, password, expected = 200) {
  const response = await fetch(`${base}/api/staff/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'operator@example.test', password }),
  });
  assert.equal(response.status, expected);
  if (expected !== 200) return;
  return (await response.json()).token;
}

const previewToken = await login(preview, process.env.CMS_TEST_PASSWORD);
await login(restore, process.env.CMS_TEST_PASSWORD, 401);
await login(preview, process.env.CMS_RESTORE_PASSWORD, 401);
const restoreToken = await login(restore, process.env.CMS_RESTORE_PASSWORD);
const versions = (base, token) => fetch(`${base}/api/operations-settings/versions`, { headers: { Authorization: `JWT ${token}` } });
assert.ok([401, 403].includes((await versions(restore, previewToken)).status));
assert.ok([401, 403].includes((await versions(preview, restoreToken)).status));
const history = await versions(restore, restoreToken);
assert.equal(history.status, 200);
assert.deepEqual((await history.json()).docs.map(({ version }) => version.handoffNote).sort(), ['changed private value', 'private value']);
const published = await fetch(`${restore}/published/${slug}`);
assert.equal(published.status, 200);
assert.deepEqual(await published.json(), { slug, title: 'Reviewed title', body: 'Reviewed body' });
