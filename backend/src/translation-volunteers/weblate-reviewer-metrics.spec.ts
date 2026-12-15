import { afterEach, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  reviewLanguages,
  volunteerInput,
} from './translation-volunteers.contract';
import {
  fetchReviewerCounts,
  WeblateReviewerMetrics,
} from './weblate-reviewer-metrics';

const origin = 'https://translate.2lovelaces.com/api/';
const project = `${origin}projects/1694-io/`;
const register = JSON.parse(
  readFileSync(
    resolve(__dirname, '../../../frontend/scripts/weblate/reviewers.json'),
    'utf8',
  ),
) as {
  project: string;
  languages: { locale: string; weblate: string; name: string }[];
};

function web({
  broken = false,
  foreign = false,
  overlap = false,
  missingRole = false,
} = {}) {
  const groups = register.languages
    .filter(({ locale }) => locale !== 'en')
    .map(({ name, weblate }, index) => ({
      id: index + 1,
      name: `Review ${name}`,
      defining_project: project,
      project_selection: 0,
      language_selection: 0,
      projects: [project],
      languages: [`${origin}languages/${weblate}/`],
      roles: [`${origin}roles/1/`],
      components: [],
    }));
  const de = groups.find(({ name }) => name === 'Review German');
  const zh = groups.find(({ name }) => name === 'Review Simplified Chinese');
  if (!de || !zh) throw new Error('Missing fixture languages');
  const users = [
    { username: 'multilingual', groups: [de.id, zh.id, zh.id], active: true },
    { username: 'deactivated', groups: [de.id], active: false },
    { username: 'revoked', groups: [], active: true },
    { username: 'other-language', groups: [zh.id], active: true },
    { username: 'superuser', groups: [zh.id], active: true, superuser: true },
  ].map(({ username, active, groups, superuser }) => ({
    username,
    is_active: active,
    is_superuser: superuser ?? false,
    groups: groups.map((id) => `${origin}groups/${id}/`),
  }));
  if (overlap) users[3] = users[1];
  if (missingRole) zh.roles = [`${origin}roles/2/`];
  const page = (
    results: unknown[],
    next: string | null = null,
    count = results.length,
  ) => Response.json({ count, results, next });
  return vi.fn(async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    await Promise.resolve();
    expect(init?.method).toBe('GET');
    expect(init?.redirect).toBe('error');
    if (broken)
      return new Response('private upstream details', { status: 503 });
    const parsed = new URL(
      typeof url === 'string' ? url : url instanceof URL ? url.href : url.url,
    );
    switch (parsed.pathname) {
      case '/api/projects/1694-io/':
        return Response.json({ slug: '1694-io', translation_review: true });
      case '/api/groups/':
        return page(groups);
      case '/api/roles/':
        return page([{ id: 1, permissions: ['unit.review'] }]);
      case '/api/users/':
        return parsed.searchParams.has('page')
          ? page(users.slice(2), null, users.length)
          : page(
              users.slice(0, 2),
              foreign
                ? 'https://wrong.example/api/users/?page=2'
                : `${origin}users/?page=2`,
              users.length,
            );
      default:
        throw new Error('Unexpected API path');
    }
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('validates the five site targets against the approval register including zh_Hans', () => {
  expect(register.project).toBe('1694-io');
  expect(reviewLanguages).toEqual(
    Object.fromEntries(
      register.languages
        .filter(({ locale }) => locale !== 'en')
        .map(({ locale, name, weblate }) => [
          locale,
          { code: weblate, group: `Review ${name}` },
        ]),
    ),
  );
  expect(
    volunteerInput.parse({ username: ' Volunteer+name ', locale: 'zh' }),
  ).toEqual({ username: 'Volunteer+name', locale: 'zh' });
  for (const locale of ['zh_Hans', 'en', 'fr', 'toString', '__proto__'])
    expect(volunteerInput.safeParse({ username: 'v', locale }).success).toBe(
      false,
    );
  expect(
    volunteerInput.safeParse({
      username: 'v',
      locale: 'de',
      email: 'not collected',
    }).success,
  ).toBe(false);
});

it('counts active assigned accounts once per target, independent of pending requests or broad roles', async () => {
  await expect(fetchReviewerCounts('test', web())).resolves.toEqual({
    de: 1,
    ja: 0,
    sw: 0,
    zh: 2,
    vi: 0,
  });
});

it('rejects overlapping pages even when the reported total is unchanged', async () => {
  await expect(
    fetchReviewerCounts('test', web({ overlap: true })),
  ).rejects.toThrow('Incomplete Weblate list');
});

it('does not publish zero for an unresolved team role', async () => {
  await expect(
    fetchReviewerCounts('test', web({ missingRole: true })),
  ).rejects.toThrow('Unknown Weblate role');
});

it('fails closed on a foreign pagination link without forwarding the token', async () => {
  const send = web({ foreign: true });
  await expect(fetchReviewerCounts('test', send)).rejects.toThrow(
    'Invalid Weblate API URL',
  );
  expect(
    send.mock.calls.every(
      ([url]) => url instanceof URL && url.href.startsWith(origin),
    ),
  ).toBe(true);
});

it('coalesces reads and serves only aggregate stale data until the stale limit', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  const send = web();
  vi.stubGlobal('fetch', send);
  const metrics = new WeblateReviewerMetrics(
    new ConfigService({ WEBLATE_METRICS_READ_TOKEN: 'test' }),
  );
  const results = await Promise.all([metrics.read(), metrics.read()]);
  expect(results[0]).toEqual({
    state: 'available',
    counts: { de: 1, ja: 0, sw: 0, zh: 2, vi: 0 },
    observedAt: '2026-12-01T10:00:00.000Z',
  });
  expect(results[1]).toEqual(results[0]);
  expect(send).toHaveBeenCalledTimes(5);
  vi.stubGlobal('fetch', web({ broken: true }));
  vi.setSystemTime(new Date('2026-12-01T10:06:00Z'));
  await expect(metrics.read()).resolves.toEqual({
    ...results[0],
    state: 'stale',
  });
  vi.setSystemTime(new Date('2026-12-01T11:00:01Z'));
  await expect(metrics.read()).resolves.toEqual({ state: 'unavailable' });
});
