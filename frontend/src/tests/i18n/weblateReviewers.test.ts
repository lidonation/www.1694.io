// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { locales } from '@/constants/locales';
import register from '../../../scripts/weblate/reviewers.json';
import {
  checkReviewers,
  pendingLanguages,
  syncReviewers,
  validateRegister,
} from '../../../scripts/weblate/reviewers.mjs';

type Entry = (typeof register.languages)[number] & {
  reviewer: string | null;
  rightsGiven: string | null;
};
type Register = { project: string; languages: Entry[] };
type Init = { method?: string; body?: Record<string, unknown> };
type Group = {
  id: number;
  name: string;
  defining_project: string | null;
  project_selection: number;
  language_selection: number;
  roles: string[];
  languages: string[];
  projects: string[];
  components: string[];
};
type User = { username: string; is_superuser: boolean; groups: string[] };

const API = 'https://weblate.test/api/';
const variants = [...locales.variants];
const today = new Date('2026-12-01T12:00:00Z');
const projectUrl = `${API}projects/site/`;
const groupUrl = (id: number) => `${API}groups/${id}/`;
const roleUrl = (id: number) => `${API}roles/${id}/`;
const languageUrl = (code: string) => `${API}languages/${code}/`;

function withReviewers(reviewers: Record<string, string>): Register {
  return {
    project: 'site',
    languages: register.languages.map((entry) =>
      reviewers[entry.locale]
        ? {
            ...entry,
            reviewer: reviewers[entry.locale],
            rightsGiven: '2026-11-30',
          }
        : { ...entry, reviewer: null, rightsGiven: null },
    ),
  };
}

function fakeWeblate({ sourceReview = false, translationReview = true } = {}) {
  const roles = [
    { id: 14, name: 'Power user', permissions: ['suggestion.add'] },
    { id: 15, name: 'Review strings', permissions: ['unit.review'] },
    { id: 5, name: 'Administration', permissions: ['unit.review'] },
  ];
  const groups: Group[] = [
    {
      id: 3,
      name: 'Users',
      defining_project: null,
      project_selection: 3,
      language_selection: 1,
      roles: [roleUrl(14)],
      languages: [],
      projects: [],
      components: [],
    },
    {
      id: 8,
      name: 'Review',
      defining_project: projectUrl,
      project_selection: 0,
      language_selection: 1,
      roles: [roleUrl(15)],
      languages: [],
      projects: [projectUrl],
      components: [],
    },
  ];
  const users: User[] = ['anna', 'kenji', 'amani', 'li', 'minh', 'eve'].map(
    (username) => ({
      username,
      is_superuser: false,
      groups: [groupUrl(3)],
    }),
  );
  const writes: string[] = [];
  const project = {
    id: 1,
    slug: 'site',
    url: projectUrl,
    access_control: 0,
    source_review: sourceReview,
    translation_review: translationReview,
  };
  const group = (id: string) => {
    const found = groups.find((item) => item.id === Number(id));
    if (!found) throw new Error(`no group ${id}`);
    return found;
  };
  const user = (name: string) => {
    const found = users.find((item) => item.username === name);
    if (!found) throw new Error('Weblate GET users/ returned 404');
    return found;
  };
  const request = async (path: string, init: Init = {}) => {
    const method = init.method || 'GET';
    if (method !== 'GET') writes.push(`${method} ${path}`);
    const body = init.body ?? {};
    let match: RegExpMatchArray | null;
    if (method === 'GET' && path === 'projects/site/') return project;
    if (method === 'GET' && path === 'projects/other/')
      return { id: 2, slug: 'other', url: `${API}projects/other/` };
    if (method === 'GET' && path === 'components/other/docs/')
      return { id: 7, slug: 'docs', url: `${API}components/other/docs/` };
    if (method === 'GET' && path === 'projects/site/languages/')
      return ['en', 'de', 'ja', 'sw', 'zh_Hans', 'vi'].map((code) => ({
        code,
      }));
    if (method === 'GET' && path === 'roles/?page_size=1000')
      return { results: roles, next: null };
    if (method === 'GET' && path === 'groups/?page_size=1000')
      return { results: groups, next: null };
    if (method === 'GET' && path === 'users/?page_size=1000')
      return { results: users, next: null };
    if (method === 'POST' && path === 'groups/') {
      const created: Group = {
        id: Math.max(...groups.map((item) => item.id)) + 1,
        name: String(body.name),
        defining_project: String(body.defining_project),
        project_selection: Number(body.project_selection),
        language_selection: Number(body.language_selection),
        roles: [],
        languages: [],
        projects: [String(body.defining_project)],
        components: [],
      };
      groups.push(created);
      return created;
    }
    if ((match = path.match(/^groups\/(\d+)\/$/)) && method === 'PATCH')
      return Object.assign(group(match[1]), body);
    if ((match = path.match(/^groups\/(\d+)\/roles\/$/)) && method === 'POST')
      return group(match[1]).roles.push(roleUrl(Number(body.role_id)));
    if ((match = path.match(/^groups\/(\d+)\/roles\/(\d+)\/$/))) {
      const target = group(match[1]);
      target.roles = target.roles.filter((url) => url !== roleUrl(+match![2]));
      return null;
    }
    if ((match = path.match(/^groups\/(\d+)\/languages\/$/)))
      return group(match[1]).languages.push(
        languageUrl(String(body.language_code)),
      );
    if ((match = path.match(/^groups\/(\d+)\/languages\/([\w-]+)\/$/))) {
      const target = group(match[1]);
      target.languages = target.languages.filter(
        (url) => url !== languageUrl(match![2]),
      );
      return null;
    }
    if ((match = path.match(/^groups\/(\d+)\/projects\/(\d+)\/$/))) {
      const target = group(match[1]);
      const slug = match[2] === '1' ? 'site' : 'other';
      target.projects = target.projects.filter(
        (url) => url !== `${API}projects/${slug}/`,
      );
      return null;
    }
    if ((match = path.match(/^groups\/(\d+)\/components\/(\d+)\/$/))) {
      const target = group(match[1]);
      target.components = target.components.filter(
        (url) => !(match![2] === '7' && url === `${API}components/other/docs/`),
      );
      return null;
    }
    if ((match = path.match(/^users\/([\w.@+-]+)\/groups\/$/))) {
      const target = user(match[1]);
      const url = groupUrl(Number(body.group_id));
      target.groups =
        method === 'POST'
          ? [...target.groups, url]
          : target.groups.filter((item) => item !== url);
      return null;
    }
    throw new Error(`Unexpected ${method} ${path}`);
  };
  return { request, groups, users, roles, project, writes };
}

const options = (api: ReturnType<typeof fakeWeblate>) => ({
  request: api.request,
  baseUrl: API,
});
const managed = (api: ReturnType<typeof fakeWeblate>) =>
  api.groups.filter((group) => group.name.startsWith('Review '));

describe('reviewer register', () => {
  test('the committed register covers every site locale', () => {
    expect(() => validateRegister(register, variants, today)).not.toThrow();
    expect(register.languages.map((entry) => entry.locale).sort()).toEqual(
      [...variants].sort(),
    );
  });

  test('pending languages are named until every row has a reviewer and a date', () => {
    expect(pendingLanguages(register)).toEqual([
      'English',
      'German',
      'Japanese',
      'Swahili',
      'Simplified Chinese',
      'Vietnamese',
    ]);
    const full = withReviewers({
      en: 'eve',
      de: 'anna',
      ja: 'kenji',
      sw: 'amani',
      zh: 'li',
      vi: 'minh',
    });
    expect(pendingLanguages(validateRegister(full, variants, today))).toEqual(
      [],
    );
  });

  test.each([
    [
      'a missing locale',
      (r: Register) => r.languages.pop(),
      /missing locale vi/,
    ],
    [
      'a duplicate locale',
      (r: Register) => (r.languages[1] = { ...r.languages[0] }),
      /duplicate locale en/,
    ],
    [
      'a reviewer without a date',
      (r: Register) => (r.languages[1].reviewer = 'anna'),
      /German: reviewer and rightsGiven/,
    ],
    [
      'a date in the future',
      (r: Register) =>
        Object.assign(r.languages[1], {
          reviewer: 'anna',
          rightsGiven: '2026-12-02',
        }),
      /German: rightsGiven/,
    ],
    [
      'an impossible date',
      (r: Register) =>
        Object.assign(r.languages[1], {
          reviewer: 'anna',
          rightsGiven: '2026-02-30',
        }),
      /German: rightsGiven/,
    ],
    [
      'an unsafe username',
      (r: Register) =>
        Object.assign(r.languages[1], {
          reviewer: '../admin',
          rightsGiven: '2026-11-30',
        }),
      /German: invalid reviewer/,
    ],
    [
      'one person for two languages',
      (r: Register) => {
        Object.assign(r.languages[1], {
          reviewer: 'anna',
          rightsGiven: '2026-11-30',
        });
        Object.assign(r.languages[2], {
          reviewer: 'anna',
          rightsGiven: '2026-11-30',
        });
      },
      /anna reviews more than one language/,
    ],
    [
      'an unsafe project slug',
      (r: Register) => (r.project = '../x'),
      /project slug/,
    ],
  ])('rejects %s', (_, mutate, message) => {
    const copy: Register = structuredClone(withReviewers({}));
    mutate(copy);
    expect(() => validateRegister(copy, variants, today)).toThrow(message);
  });
});

describe('syncReviewers', () => {
  test('creates one review group per language, scoped to that language and project', async () => {
    const api = fakeWeblate();
    await syncReviewers(
      withReviewers({ de: 'anna', ja: 'kenji' }),
      options(api),
    );
    expect(managed(api).map((group) => group.name)).toEqual([
      'Review English',
      'Review German',
      'Review Japanese',
      'Review Swahili',
      'Review Simplified Chinese',
      'Review Vietnamese',
    ]);
    for (const group of managed(api)) {
      expect(group).toMatchObject({
        defining_project: projectUrl,
        project_selection: 0,
        language_selection: 0,
        roles: [roleUrl(15)],
        projects: [projectUrl],
      });
      expect(group.languages).toHaveLength(1);
    }
    const german = managed(api).find(
      (group) => group.name === 'Review German',
    )!;
    expect(german.languages).toEqual([languageUrl('de')]);
    expect(
      managed(api).find((group) => group.name === 'Review Simplified Chinese')!
        .languages,
    ).toEqual([languageUrl('zh_Hans')]);
    const anna = api.users.find((user) => user.username === 'anna')!;
    expect(anna.groups).toContain(groupUrl(german.id));
    expect(api.groups.find((group) => group.id === 8)!.roles).toEqual([
      roleUrl(15),
    ]);
  });

  test('a second run writes nothing', async () => {
    const api = fakeWeblate();
    const people = withReviewers({ de: 'anna', vi: 'minh' });
    await syncReviewers(people, options(api));
    const before = api.writes.length;
    const result = await syncReviewers(people, options(api));
    expect(api.writes.slice(before)).toEqual([]);
    expect(result.changes).toEqual([]);
  });

  test('repairs drift and removes members the register does not list', async () => {
    const api = fakeWeblate();
    await syncReviewers(withReviewers({ de: 'anna' }), options(api));
    const german = managed(api).find(
      (group) => group.name === 'Review German',
    )!;
    german.language_selection = 1;
    german.roles.push(roleUrl(5));
    german.languages.push(languageUrl('ja'));
    german.projects.push(`${API}projects/other/`);
    german.components.push(`${API}components/other/docs/`);
    api.users
      .find((user) => user.username === 'eve')!
      .groups.push(groupUrl(german.id));
    const { changes } = await syncReviewers(
      withReviewers({ de: 'anna' }),
      options(api),
    );
    expect(changes).toEqual(
      expect.arrayContaining([
        'Review German: scope set to the listed language and project',
        'Review German: removed role 5',
        'Review German: removed language ja',
        'Review German: removed project other',
        'Review German: removed component other/docs',
        'Review German: removed eve',
      ]),
    );
    expect(german).toMatchObject({
      language_selection: 0,
      roles: [roleUrl(15)],
      languages: [languageUrl('de')],
      projects: [projectUrl],
      components: [],
    });
    expect(
      api.users.find((user) => user.username === 'eve')!.groups,
    ).not.toContain(groupUrl(german.id));
  });

  test('fails before writing when a listed reviewer has no Weblate account', async () => {
    const api = fakeWeblate();
    await expect(
      syncReviewers(withReviewers({ de: 'ghost' }), options(api)),
    ).rejects.toThrow(/ghost has no Weblate account/);
    expect(api.writes).toEqual([]);
  });

  test('fails when the project lacks a register language', async () => {
    const api = fakeWeblate();
    const odd = withReviewers({});
    odd.languages[5] = { ...odd.languages[5], weblate: 'th' };
    await expect(syncReviewers(odd, options(api))).rejects.toThrow(
      /Vietnamese \(th\) is not a language of project site/,
    );
  });
});

describe('checkReviewers', () => {
  const all = { de: 'anna', ja: 'kenji', sw: 'amani', zh: 'li', vi: 'minh' };

  test('each listed reviewer can approve their own language and no other', async () => {
    const api = fakeWeblate();
    const people = withReviewers(all);
    await syncReviewers(people, options(api));
    const report = await checkReviewers(people, options(api));
    expect(report.problems).toEqual([]);
    expect(report.reviewers).toEqual([
      { language: 'German', reviewer: 'anna', approves: ['de'] },
      { language: 'Japanese', reviewer: 'kenji', approves: ['ja'] },
      { language: 'Swahili', reviewer: 'amani', approves: ['sw'] },
      { language: 'Simplified Chinese', reviewer: 'li', approves: ['zh_Hans'] },
      { language: 'Vietnamese', reviewer: 'minh', approves: ['vi'] },
    ]);
  });

  test('a listed reviewer in the all-language project Review team fails', async () => {
    const api = fakeWeblate();
    const people = withReviewers(all);
    await syncReviewers(people, options(api));
    api.users
      .find((user) => user.username === 'anna')!
      .groups.push(groupUrl(8));
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toEqual([
      'anna (German) can also approve ja, sw, vi, zh_Hans',
    ]);
  });

  test('a review permission granted to every signed-in user fails', async () => {
    const api = fakeWeblate();
    const people = withReviewers(all);
    await syncReviewers(people, options(api));
    api.roles.find((role) => role.id === 14)!.permissions.push('unit.review');
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toHaveLength(5);
    expect(problems[0]).toMatch(/^anna \(German\) can also approve ja, sw/);
  });

  test('a superuser reviewer fails', async () => {
    const api = fakeWeblate();
    const people = withReviewers({ de: 'anna' });
    await syncReviewers(people, options(api));
    api.users.find((user) => user.username === 'anna')!.is_superuser = true;
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toContain(
      'anna (German) is a superuser and can approve every language',
    );
  });

  test('a reviewer missing from their group fails', async () => {
    const api = fakeWeblate();
    const people = withReviewers({ de: 'anna' });
    await syncReviewers(people, options(api));
    const anna = api.users.find((user) => user.username === 'anna')!;
    anna.groups = [groupUrl(3)];
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toEqual([
      'anna (German) cannot approve de',
      'Review German: members are none, expected anna',
    ]);
  });

  test('missing or drifted groups fail without writing', async () => {
    const api = fakeWeblate();
    const { problems } = await checkReviewers(withReviewers({}), options(api));
    expect(problems).toContain('Review German: group is missing');
    expect(api.writes).toEqual([]);
  });

  test('English approval waits for source review and is reported, not failed', async () => {
    const off = fakeWeblate();
    const people = withReviewers({ ...all, en: 'eve' });
    await syncReviewers(people, options(off));
    const report = await checkReviewers(people, options(off));
    expect(report.problems).toEqual([]);
    expect(report.notes).toEqual([
      'English: source review is off in site, so eve cannot approve English until a maintainer turns it on',
    ]);
    expect(report.reviewers[0]).toEqual({
      language: 'English',
      reviewer: 'eve',
      approves: [],
    });

    const on = fakeWeblate({ sourceReview: true });
    await syncReviewers(people, options(on));
    const enabled = await checkReviewers(people, options(on));
    expect(enabled.problems).toEqual([]);
    expect(enabled.notes).toEqual([]);
    expect(enabled.reviewers[0].approves).toEqual(['en']);
  });
  test('a team that also covers components fails the scope check', async () => {
    const api = fakeWeblate();
    const people = withReviewers({ de: 'anna' });
    await syncReviewers(people, options(api));
    managed(api)
      .find((group) => group.name === 'Review German')!
      .components.push(`${API}components/other/docs/`);
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toEqual(['Review German: components should be none']);
  });

  test('nobody can approve while translation review is off', async () => {
    const api = fakeWeblate({ translationReview: false });
    const people = withReviewers({ de: 'anna' });
    await syncReviewers(people, options(api));
    const report = await checkReviewers(people, options(api));
    expect(report.reviewers).toEqual([
      { language: 'German', reviewer: 'anna', approves: [] },
    ]);
    expect(report.problems).toEqual([
      'Translation review is off in site, so nobody can approve translations',
      'anna (German) cannot approve de',
    ]);
  });

  test('an unknown project selection mode counts as covering the project', async () => {
    const api = fakeWeblate();
    const people = withReviewers({ de: 'anna' });
    await syncReviewers(people, options(api));
    api.groups.push({
      id: 40,
      name: 'Workspace reviewers',
      defining_project: null,
      project_selection: 9,
      language_selection: 1,
      roles: [roleUrl(15)],
      languages: [],
      projects: [],
      components: [],
    });
    api.users
      .find((user) => user.username === 'anna')!
      .groups.push(groupUrl(40));
    const { problems } = await checkReviewers(people, options(api));
    expect(problems).toEqual([
      'anna (German) can also approve ja, sw, vi, zh_Hans',
    ]);
  });
});
