import { afterEach, expect, test, vi } from 'vitest';
import {
  decideDetailChange,
  getDetailQueue,
  getEntityDetails,
  saveEntityDetails,
} from '@/services/requests/entityDetails';

afterEach(() => vi.unstubAllGlobals());
const reply = (status: number, body: unknown = {}) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

test('text alone is a JSON patch with the session cookie; a logo goes as a form with its rights statement', async () => {
  const fetch = reply(200, { saved: true });
  vi.stubGlobal('fetch', fetch);
  expect(
    await saveEntityDetails('kijani-labs', { description: 'New' }, null),
  ).toEqual({ status: 'saved' });
  let [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toMatch(/\/entities\/kijani-labs\/details$/);
  expect(init).toMatchObject({
    method: 'PATCH',
    credentials: 'include',
    body: '{"description":"New"}',
  });
  const logo = new File(['png'], 'logo.png', { type: 'image/png' });
  await saveEntityDetails('kijani-labs', { name: 'Kijani Labs Ltd' }, logo);
  [url, init] = fetch.mock.calls[1] as [string, RequestInit];
  const form = init.body as FormData;
  expect(form.get('logoRights')).toBe('true');
  expect(form.get('name')).toBe('Kijani Labs Ltd');
  expect(form.get('logo')).toBeInstanceOf(File);
  expect(new Headers(init.headers).has('Content-Type')).toBe(false);
});

test('a refusal names its fields; anything else is could-not-save, and an invalid slug sends nothing', async () => {
  vi.stubGlobal(
    'fetch',
    reply(400, {
      issues: [
        { path: 'website', message: 'Use HTTPS' },
        { path: 'logo', message: 'Upload a PNG' },
      ],
    }),
  );
  expect(
    await saveEntityDetails('kijani-labs', { website: 'x' }, null),
  ).toEqual({
    status: 'invalid',
    errors: { website: 'refused', logo: 'refused' },
  });
  vi.stubGlobal('fetch', reply(413));
  expect(await saveEntityDetails('kijani-labs', {}, null)).toEqual({
    status: 'invalid',
    errors: { logo: 'logoSize' },
  });
  vi.stubGlobal('fetch', reply(500));
  expect(await saveEntityDetails('kijani-labs', {}, null)).toEqual({
    status: 'failed',
  });
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  expect(await saveEntityDetails('kijani-labs', {}, null)).toEqual({
    status: 'failed',
  });
  const fetch = reply(200);
  vi.stubGlobal('fetch', fetch);
  expect(await saveEntityDetails('../admin', {}, null)).toEqual({
    status: 'failed',
  });
  expect(fetch).not.toHaveBeenCalled();
});

test('the manager read is parsed, and an account that is not the manager is an error', async () => {
  vi.stubGlobal('fetch', reply(200, { published: [], changes: [] }));
  expect(await getEntityDetails('kijani-labs')).toEqual({
    published: [],
    changes: [],
  });
  vi.stubGlobal('fetch', reply(404));
  await expect(getEntityDetails('kijani-labs')).rejects.toMatchObject({
    status: 404,
  });
});

test('the review queue answers not found to anyone off the list, and decisions report a change already decided', async () => {
  vi.stubGlobal('fetch', reply(404));
  expect(await getDetailQueue(1)).toEqual({ status: 'not-found' });
  vi.stubGlobal('fetch', reply(200, { data: 'nope' }));
  expect(await getDetailQueue(1)).toEqual({ status: 'failed' });
  vi.stubGlobal('fetch', reply(409));
  expect(await decideDetailChange('id', { decision: 'approve' })).toBe('gone');
  const fetch = reply(200, { decided: true });
  vi.stubGlobal('fetch', fetch);
  expect(
    await decideDetailChange('id/../x', { decision: 'decline', reason: 'Why' }),
  ).toBe('decided');
  const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
  expect(url).toMatch(/\/entity-review\/details\/id%2F..%2Fx\/decide$/);
  expect(init.body).toBe('{"decision":"decline","reason":"Why"}');
});

test('reads one entity’s changes per item and lists them as today’s screen shows them', async () => {
  const change = (id: string, field: string) => ({
    id,
    entityId: 'ent_kijani',
    field,
    oldValue: null,
    newValue: 'New',
    submittedAt: '2026-12-02T09:00:00Z',
    state: 'pending',
    decidedAt: null,
    reason: null,
  });
  const fetch = reply(200, {
    data: [
      {
        entity: {
          id: 'ent_kijani',
          slug: 'kijani-labs',
          name: 'Kijani Labs',
          kind: 'company',
          initials: 'KL',
          logo: null,
          managers: 2,
          domain: 'kijani.example',
        },
        checkedDomains: ['kijani.example'],
        submittedAt: '2026-12-02T09:00:00Z',
        changes: [change('a', 'name'), change('b', 'website')],
      },
    ],
    totalItems: 4,
    totalChanges: 7,
    currentPage: 2,
    itemsPerPage: 1,
    totalPages: 4,
  });
  vi.stubGlobal('fetch', fetch);
  expect(await getDetailQueue(2)).toEqual({
    status: 'found',
    queue: {
      data: [
        {
          ...change('a', 'name'),
          entitySlug: 'kijani-labs',
          entityName: 'Kijani Labs',
        },
        {
          ...change('b', 'website'),
          entitySlug: 'kijani-labs',
          entityName: 'Kijani Labs',
        },
      ],
      totalItems: 7,
      currentPage: 2,
      itemsPerPage: 1,
      totalPages: 4,
    },
  });
  expect(String(fetch.mock.calls[0][0])).toMatch(
    /\/entity-review\/details\?page=2&pageSize=24$/,
  );
});
