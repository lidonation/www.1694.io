import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectSiteDisplay, validFooterUrl } from '../src/site-display.contract.ts';

const startsAt = '2026-12-17T22:00:00.000Z';
const endsAt = '2026-12-17T23:00:00.000Z';
const live = {
  _status: 'published', startsAt, endsAt, noticeEnabled: true, noticeTarget: 'help',
  copy: { en: { message: 'English notice', linkLabel: 'Get help' }, de: { message: 'Deutsche Meldung' } },
  footerLinks: { cardano: 'https://cardano.org/governance', support: 'https://www.lidonation.com', internal: 'https://internal.invalid' },
  privateNote: 'Do not project',
};

test('notice uses inclusive start, exclusive end and atomic English copy fallback', () => {
  const start = Date.parse(startsAt);
  assert.equal(projectSiteDisplay(live, 'de', start - 1).notice, null);
  assert.deepEqual(projectSiteDisplay(live, 'de', start).notice, { language: 'en', message: 'English notice', link: { target: 'help', label: 'Get help' }, endsAt });
  assert.equal(projectSiteDisplay(live, 'en', Date.parse(endsAt)).notice, null);
  assert.equal(projectSiteDisplay({ ...live, noticeEnabled: false }, 'en', start).notice, null);
});

test('projection withholds unpublished settings and unrelated fields', () => {
  assert.deepEqual(projectSiteDisplay({ ...live, _status: 'draft' }, 'en', Date.parse(startsAt)), { notice: null, footerLinks: {} });
  assert.deepEqual(projectSiteDisplay(live, 'en', Date.parse(endsAt)), { notice: null, footerLinks: { cardano: 'https://cardano.org/governance', support: 'https://www.lidonation.com' } });
});

test('each footer field is limited to its approved HTTPS destination', () => {
  for (const url of [
    'http://cardano.org/', 'https://cardano.org.evil.test', 'https://cardano.org@evil.test',
    'https://user@cardano.org/', 'https://cardano.org:443/', 'https://cardano.org/?next=evil',
    'https://cardano.org//evil.example', 'https://cardano.org/%2f', 'javascript:alert(1)',
  ]) assert.equal(validFooterUrl('cardano', url), false, url);
  assert.equal(validFooterUrl('sourceCode', 'https://gitlab.2lovelaces.io/another/project'), false);
  assert.equal(validFooterUrl('sourceCode', 'https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/issues'), true);
});

const base = process.env.CMS_TEST_URL;
test('only publishers can publish; drafts, expiry and unpublish do not leak on the same CMS', { skip: !base || !!process.env.CMS_TEST_EMPTY }, async () => {
  const login = async (role) => {
    const response = await fetch(`${base}/api/staff/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${role}@example.test`, password: process.env.CMS_TEST_PASSWORD }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).token;
  };
  const admin = `${base}/api/globals/site-display`;
  const save = (token, data, draft = false) => fetch(`${admin}?draft=${draft}`, {
    method: 'POST', headers: { ...(token ? { Authorization: `JWT ${token}` } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const load = async (locale = 'de') => {
    const result = await fetch(`${base}/site-display?draft=true&locale=${locale}`);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    return result.json();
  };
  const ok = async (response) => assert.equal(response.status, 200, await response.text());
  const [publisher, editor, operator] = await Promise.all(['publisher', 'editor', 'operator'].map(login));
  const data = {
    noticeEnabled: true, noticeTarget: 'help',
    startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 60_000).toISOString(),
    copy: { en: { message: 'Published notice', linkLabel: 'Help' }, de: { message: 'Veröffentlicht', linkLabel: 'Zur Hilfe' } },
    footerLinks: { cardano: 'https://cardano.org/governance' },
  };
  for (const token of [null, editor, operator]) {
    const headers = token ? { Authorization: `JWT ${token}` } : {};
    for (const url of [admin, `${admin}?draft=true`, `${admin}/versions`]) {
      assert.ok([401, 403, 404].includes((await fetch(url, { headers })).status), url);
    }
    assert.ok([401, 403, 404].includes((await save(token, { ...data, _status: 'published' })).status));
  }
  await ok(await save(publisher, data, true));
  assert.deepEqual(await load(), { notice: null, footerLinks: {} });
  assert.equal((await save(publisher, { ...data, _status: 'published', endsAt: data.startsAt })).status, 400);
  assert.equal((await save(publisher, { ...data, _status: 'published', footerLinks: { cardano: 'https://unsafe.example' } })).status, 400);
  await ok(await save(publisher, { ...data, _status: 'published' }));
  assert.equal((await load()).notice.message, 'Veröffentlicht');
  assert.equal((await load('vi')).notice.language, 'en');
  await ok(await save(publisher, { ...data, footerLinks: { cardano: 'https://cardano.org/draft' } }, true));
  assert.equal((await load()).footerLinks.cardano, 'https://cardano.org/governance');
  const endsAt = new Date(Date.now() + 4000).toISOString();
  await ok(await save(publisher, { ...data, _status: 'published', endsAt }));
  assert.equal((await load()).notice?.endsAt, endsAt);
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, Date.parse(endsAt) - Date.now())));
  assert.deepEqual(await load(), { notice: null, footerLinks: data.footerLinks });
  await ok(await save(publisher, { ...data, _status: 'draft' }));
  assert.deepEqual(await load(), { notice: null, footerLinks: {} });
});
