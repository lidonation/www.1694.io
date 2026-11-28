import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { profileDisplayName } from '@/lib/drepDisplay';
import {
  readDirectoryReturn,
  rememberDirectoryReturn,
} from '@/lib/directoryReturn';
import {
  profileTabFromPath,
  profileTabPath,
  profileTabsFor,
} from '@/lib/profileTabs';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';

beforeEach(() => {
  sessionStorage.clear();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example/api');
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('a DRep has five tabs in order and an automatic option three', () => {
  expect(profileTabsFor(id)).toEqual([
    'profile',
    'timeline',
    'votes',
    'delegators',
    'notes',
  ]);
  for (const option of ['drep_always_abstain', 'drep_always_no_confidence'])
    expect(profileTabsFor(option)).toEqual([
      'profile',
      'timeline',
      'delegators',
    ]);
});

test('tab addresses belong to the profile being read and the address names the tab', () => {
  expect(profileTabPath(id)).toBe(`/dreps/${id}`);
  expect(profileTabPath(id, 'notes')).toBe(`/dreps/${id}/notes`);
  expect(profileTabPath('a/b', 'votes')).toBe('/dreps/a%2Fb/votes');
  expect(profileTabFromPath(`/en/dreps/${id}`)).toBe('profile');
  expect(profileTabFromPath(`/en/dreps/${id}/votes/`)).toBe('votes');
  expect(profileTabFromPath(`/dreps/${id}/delegators?page=2`)).toBe(
    'delegators',
  );
  expect(profileTabFromPath(`/en/dreps/${id}/profile`)).toBe('profile');
  expect(profileTabFromPath(null)).toBe('profile');
});

test('the directory return address is the list view left in this tab, or the plain directory', () => {
  expect(readDirectoryReturn()).toBe('/dreps/list');
  rememberDirectoryReturn('?s=ada&page=2');
  expect(readDirectoryReturn()).toBe('/dreps/list?s=ada&page=2');
  rememberDirectoryReturn('');
  expect(readDirectoryReturn()).toBe('/dreps/list');
});

test.each([
  'https://evil.example/dreps/list',
  '//evil.example',
  '/dreps/listing',
  '/dreps/workflow/profile/new',
  'javascript:alert(1)',
])('a stored value that is not a list address (%s) is ignored', (value) => {
  sessionStorage.setItem('1694.directoryReturn', value);
  expect(readDirectoryReturn()).toBe('/dreps/list');
});

test('blocked session storage falls back to the plain directory', () => {
  vi.stubGlobal('sessionStorage', {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  });
  expect(() => rememberDirectoryReturn('?page=2')).not.toThrow();
  expect(readDirectoryReturn()).toBe('/dreps/list');
});

test('the profile name is the published name, the option label, or the shortened ID', () => {
  const named = (body: object) => ({
    view: id,
    metadata: { json_metadata: { body } },
  });
  expect(profileDisplayName(named({ givenName: ' Ada ' }), id)).toBe('Ada');
  expect(
    profileDisplayName(named({ givenName: { '@value': 'Ada L' } }), id),
  ).toBe('Ada L');
  expect(profileDisplayName(named({ dRepName: 'Legacy' }), id)).toBe('Legacy');
  expect(profileDisplayName({ view: id, drep_name: 'Claimed' }, id)).toBe(
    'Claimed',
  );
  expect(profileDisplayName(null, 'drep_always_abstain')).toBe(
    'Always Abstain',
  );
  expect(profileDisplayName({ view: id }, id)).toBe('drep1y2200…fkke0w');
  expect(
    profileDisplayName(
      { metadata: { json_metadata: { body: { givenName: { '@value': 7 } } } } },
      'short',
    ),
  ).toBe('short');
});

async function lookup(response: () => Promise<Response> | Response) {
  const fetchMock = vi.fn(response);
  vi.stubGlobal('fetch', fetchMock);
  const { getPublicDRep: fresh } =
    await import('@/services/requests/getPublicDRep');
  return { result: await fresh(id), fetchMock };
}

test('the public record is read once, without credentials, from the voter endpoint', async () => {
  const { result, fetchMock } = await lookup(() =>
    Response.json({ view: id, drep_name: 'Ada' }),
  );
  expect(result).toEqual({
    status: 'found',
    drep: { view: id, drep_name: 'Ada' },
  });
  const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
  expect(String(url)).toMatch(
    /^https:\/\/api\.example\/api\/dreps\/drep1[a-z0-9]+\/voter$/,
  );
  expect(init).toMatchObject({ cache: 'no-store', redirect: 'error' });
  expect(init.credentials).toBeUndefined();
  expect(new Headers(init.headers).has('cookie')).toBe(false);
});

test('a script credential is looked up as a script, as the proxy preflight does', async () => {
  const { bech32 } = await import('bech32');
  const hash = Buffer.alloc(28, 7);
  const cip129 = bech32.encode(
    'drep',
    bech32.toWords(Buffer.concat([Buffer.from([0x23]), hash])),
    200,
  );
  const fetchMock = vi.fn(() => Response.json({ view: cip129 }));
  vi.stubGlobal('fetch', fetchMock);
  const { getPublicDRep: fresh } =
    await import('@/services/requests/getPublicDRep');
  await fresh(cip129);
  const [url] = fetchMock.mock.calls[0] as unknown as [URL];
  expect(String(url)).toContain(
    `/dreps/${bech32.encode('drep_script', bech32.toWords(hash), 200)}/voter`,
  );
  expect((await fresh('not-a-drep')).status).toBe('not-found');
});

test('only a 404 means an unknown DRep; every other failure is a failed lookup', async () => {
  expect(
    (await lookup(() => new Response('{}', { status: 404 }))).result,
  ).toEqual({ status: 'not-found' });
  for (const response of [
    () => new Response('{}', { status: 500 }),
    () => new Response('{}', { status: 503 }),
    () => new Response('not json'),
    () => Response.json(['unexpected']),
    () => Promise.reject(new TypeError('network')),
  ])
    expect((await lookup(response)).result).toEqual({ status: 'failed' });
});

test('an API address that is not HTTP is never requested', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'file:///etc');
  const { result, fetchMock } = await lookup(() => Response.json({}));
  expect(result).toEqual({ status: 'failed' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('remembered-tab keys from earlier versions are removed and nothing else is', async () => {
  const { clearLegacyDrepTabKeys } = await import('@/lib/localStorage');
  localStorage.setItem(`DREP_LAST_TAB_${id}`, 'votes');
  localStorage.setItem('DREP_LAST_TAB_other', 'timeline');
  localStorage.setItem('1694.preferences', '{"v":1}');
  clearLegacyDrepTabKeys();
  expect(Object.keys(localStorage)).toEqual(['1694.preferences']);
  localStorage.clear();
});

test('every route beside /dreps/[drepid] is excluded from the profile lookup', async () => {
  const { readdirSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { drepSiblingRoutes } = await import('@/lib/profileTabs');
  const siblings = readdirSync(
    resolve(import.meta.dirname, '../../app/[locale]/dreps'),
    { withFileTypes: true },
  )
    .filter((entry) => entry.isDirectory() && entry.name !== '[drepid]')
    .map((entry) => entry.name);
  expect([...drepSiblingRoutes].sort()).toEqual(siblings.sort());
});
