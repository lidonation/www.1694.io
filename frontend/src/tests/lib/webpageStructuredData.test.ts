import { afterEach, expect, test, vi } from 'vitest';
import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import {
  aboutDrepsData,
  agentsPageData,
  apiDocsPageData,
  cipReaderData,
  homeData,
  listGraph,
  pageGraph,
  roadmapData,
} from '@/lib/webpageStructuredData';
import { publicCanonical, publicRouteMetadata } from '@/lib/publicMetadata';
import type { HistoryPage } from '@/lib/cip1694/history';
import { CIP_NAME, CIP_SOURCE } from '@/lib/cip1694/markdown';
import type { CipReaderState } from '@/lib/cip1694/types';

afterEach(() => vi.unstubAllEnvs());

test('the canonical helper is the URL the route metadata publishes', () => {
  vi.stubEnv('SITE_ORIGIN', 'https://canonical.example');
  expect(publicCanonical('de', '/')).toBe('https://canonical.example/de');
  expect(publicCanonical('de', '/dreps')).toBe(
    publicRouteMetadata('de', '/dreps').alternates?.canonical,
  );
});

const surveyUrl = 'https://www.1694.io/de/cardano-governance-surveys/s1';
const survey = {
  '@type': 'CreativeWork',
  '@id': `${surveyUrl}#survey`,
  name: 'A survey',
};
const page = {
  locale: 'de',
  path: '/cardano-governance-surveys/s1',
  indexable: true,
  name: 'A survey',
  inLanguage: 'en',
} as const;

test('a page graph links the page to its site, breadcrumb and subject', () => {
  const site = { '@type': 'WebSite', '@id': 'https://www.1694.io/#website' };
  const trail = {
    '@type': 'BreadcrumbList',
    '@id': `${surveyUrl}#breadcrumbs`,
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Startseite',
        item: 'https://www.1694.io/de',
      },
      { '@type': 'ListItem', position: 2, name: 'Umfrage', item: surveyUrl },
    ],
  };
  expect(
    pageGraph({
      ...page,
      isPartOf: site,
      trail: [{ label: 'Startseite', href: '/' }, { label: 'Umfrage' }],
      mainEntity: survey,
    }),
  ).toEqual({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': surveyUrl,
        url: surveyUrl,
        name: 'A survey',
        inLanguage: 'en',
        isPartOf: { '@id': site['@id'] },
        breadcrumb: { '@id': trail['@id'] },
        mainEntity: { '@id': survey['@id'] },
      },
      site,
      trail,
      survey,
    ],
  });
});

test('nodes about the subject follow it, and never go out without it', () => {
  const data = {
    '@type': 'Dataset',
    '@id': `${surveyUrl}#dataset`,
    isBasedOn: { '@id': survey['@id'] },
  };
  const related = [{ ...data, description: '' }, null];
  expect(
    pageGraph({ ...page, mainEntity: survey, related })?.['@graph'].slice(1),
  ).toStrictEqual([survey, data]);
  expect(pageGraph({ ...page, mainEntity: null, related })).toBeNull();
  expect(
    pageGraph({ ...page, indexable: false, mainEntity: survey, related }),
  ).toBeNull();
});

test('a page graph omits unknown fields and keeps false and zero', () => {
  const graph = pageGraph({
    ...page,
    inLanguage: null,
    trail: [],
    mainEntity: {
      ...survey,
      description: '',
      dateModified: undefined,
      author: null,
      keywords: [],
      position: 0,
      isAccessibleForFree: false,
    },
  });
  // toStrictEqual tells an omitted field from an undefined one.
  expect(graph?.['@graph']).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': surveyUrl,
      url: surveyUrl,
      name: 'A survey',
      mainEntity: { '@id': survey['@id'] },
    },
    { ...survey, position: 0, isAccessibleForFree: false },
  ]);
});

test('a page can name a more specific type and leave out a placeholder title', () => {
  expect(
    pageGraph({
      ...page,
      type: 'ProfilePage',
      name: null,
      mainEntity: 'none',
    })?.['@graph'],
  ).toStrictEqual([
    {
      '@type': 'ProfilePage',
      '@id': surveyUrl,
      url: surveyUrl,
      inLanguage: 'en',
    },
  ]);
});

test('a page graph names the publisher of the page, not of its subject', () => {
  const publisher = {
    '@type': 'Organization',
    '@id': 'https://publisher.example/#organization',
    name: 'A publisher',
  };
  const graph = pageGraph({
    ...page,
    publisher: { ...publisher, url: undefined, logo: '', sameAs: [] },
    mainEntity: survey,
  });
  expect(graph?.['@graph']).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': surveyUrl,
      url: surveyUrl,
      name: 'A survey',
      inLanguage: 'en',
      publisher: { '@id': publisher['@id'] },
      mainEntity: { '@id': survey['@id'] },
    },
    publisher,
    survey,
  ]);
});

test('a noindex page or an unreadable subject publishes nothing', () => {
  expect(
    pageGraph({ ...page, indexable: false, mainEntity: 'none' }),
  ).toBeNull();
  expect(
    pageGraph({ ...page, indexable: false, mainEntity: survey }),
  ).toBeNull();
  expect(pageGraph({ ...page, mainEntity: null })).toBeNull();
  // `record && {...}` is undefined when the record was not found.
  expect(pageGraph({ ...page, mainEntity: undefined })).toBeNull();
});

test('a page without a subject says so and is still described', () => {
  expect(pageGraph({ ...page, mainEntity: 'none' })?.['@graph']).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': surveyUrl,
      url: surveyUrl,
      name: 'A survey',
      inLanguage: 'en',
    },
  ]);
});

type Level = { position: number; name: string; item: string };
const levels = (trail: BreadcrumbItem[], query?: string) =>
  (
    pageGraph({ ...page, query, trail, mainEntity: 'none' })?.['@graph'].find(
      (node) => node['@type'] === 'BreadcrumbList',
    )?.itemListElement as Level[] | undefined
  )?.map(({ position, name, item }) => [
    position,
    name,
    item.replace('https://www.1694.io', ''),
  ]);
const home = { label: 'Startseite', href: '/' };

test('a trail of any depth keeps its order, names and links', () => {
  const current = '/de/cardano-governance-surveys/s1';
  expect(levels([home, { label: 'A' }])).toEqual([
    [1, 'Startseite', '/de'],
    [2, 'A', current],
  ]);
  expect(levels([home, { label: 'A', href: '/a' }, { label: 'B' }])).toEqual([
    [1, 'Startseite', '/de'],
    [2, 'A', '/de/a'],
    [3, 'B', current],
  ]);
  expect(
    levels([
      home,
      { label: 'A', href: '/a' },
      { label: 'B', href: '/a?group=b&cycle=c' },
      { label: 'C' },
    ]),
  ).toEqual([
    [1, 'Startseite', '/de'],
    [2, 'A', '/de/a'],
    [3, 'B', '/de/a?group=b&cycle=c'],
    [4, 'C', current],
  ]);
});

test('a level without a page or a name is left out and the rest renumbered', () => {
  const trail = [
    home,
    { label: 'Unlinked' },
    { label: ' ', href: '/nameless' },
    { label: 'A', href: '/a' },
    { label: 'B' },
  ];
  expect(levels(trail)?.map(([position, name]) => [position, name])).toEqual([
    [1, 'Startseite'],
    [2, 'A'],
    [3, 'B'],
  ]);
  // One level is not a trail, so neither the list nor a reference is published.
  expect(
    pageGraph({
      ...page,
      trail: [{ label: 'Unlinked' }, { label: 'B' }],
      mainEntity: 'none',
    })?.['@graph'],
  ).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': surveyUrl,
      url: surveyUrl,
      name: 'A survey',
      inLanguage: 'en',
    },
  ]);
});

test('a page without a name of its own publishes no trail', () => {
  // Otherwise the trail would end at the parent, as if the page were its list.
  const trail = [home, { label: 'A', href: '/a' }, { label: ' ' }];
  expect(levels(trail)).toBeUndefined();
});

const lidoNation = {
  '@type': 'Organization',
  '@id': 'https://www.lidonation.com/#organization',
  name: 'Lido Nation',
  url: 'https://www.lidonation.com',
  logo: 'https://www.lidonation.com/img/llogo-transparent.png',
};

test('an indexed variant of a page is described at its own address', () => {
  const graph = pageGraph({
    ...page,
    query: 'page=2',
    trail: [home, { label: 'A' }],
    mainEntity: 'none',
  })?.['@graph'];
  expect(graph?.[0]).toMatchObject({
    '@id': `${surveyUrl}?page=2`,
    breadcrumb: { '@id': `${surveyUrl}?page=2#breadcrumbs` },
  });
  expect(levels([home, { label: 'A' }], 'page=2')?.[1]).toEqual([
    2,
    'A',
    '/de/cardano-governance-surveys/s1?page=2',
  ]);
});

test('only a list with its own search says how to search it', () => {
  const pageNode = (path: '/dreps/list' | '/dreps/notes', query?: string) =>
    pageGraph({ ...page, path, query, mainEntity: 'none' })?.['@graph'][0];
  const action = {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: 'https://www.1694.io/de/dreps/list?s={search_term_string}',
    },
    'query-input': 'required name=search_term_string',
  };
  expect(pageNode('/dreps/list')?.potentialAction).toEqual(action);
  // A search starts on the first page, whichever page describes it.
  expect(pageNode('/dreps/list', 'page=2')?.potentialAction).toEqual(action);
  expect(pageNode('/dreps/notes')).not.toHaveProperty('potentialAction');
});

test('the home graph keeps one site identity on the configured origin', () => {
  vi.stubEnv('SITE_ORIGIN', 'https://canonical.example');
  expect(homeData('en', 'Governance explorer')?.['@graph']).toEqual([
    {
      '@type': 'WebPage',
      '@id': 'https://canonical.example/en',
      url: 'https://canonical.example/en',
      name: 'Governance explorer',
      inLanguage: 'en',
      isPartOf: { '@id': 'https://canonical.example/#website' },
      publisher: { '@id': lidoNation['@id'] },
    },
    lidoNation,
    {
      '@type': 'WebSite',
      '@id': 'https://canonical.example/#website',
      url: 'https://canonical.example/',
      name: '1694.io',
      publisher: { '@id': lidoNation['@id'] },
    },
  ]);
});

test('About DReps describes the localized page, its breadcrumb and what a DRep is', () => {
  const url = 'https://www.1694.io/de/dreps';
  // One address in every language, like the DReps themselves.
  const term = 'https://www.1694.io/dreps#drep';
  expect(
    aboutDrepsData('de', {
      home: 'Startseite',
      learn: 'Lernen',
      title: 'Über DReps',
      lead: 'Ein DRep stimmt ab.',
    })?.['@graph'],
  ).toEqual([
    {
      '@type': 'WebPage',
      '@id': url,
      url,
      name: 'Über DReps',
      description: 'Ein DRep stimmt ab.',
      inLanguage: 'de',
      publisher: { '@id': lidoNation['@id'] },
      breadcrumb: { '@id': `${url}#breadcrumbs` },
      mainEntity: { '@id': term },
    },
    lidoNation,
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumbs`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Startseite',
          item: 'https://www.1694.io/de',
        },
        { '@type': 'ListItem', position: 2, name: 'Über DReps', item: url },
      ],
    },
    {
      '@type': 'DefinedTerm',
      '@id': term,
      name: 'DRep',
      description: 'Ein DRep stimmt ab.',
    },
  ]);
});

test.each([
  ['AI agents', 'ai-agents', agentsPageData],
  ['API', 'api', apiDocsPageData],
])('the %s page is described by its title, lead and trail', (_, path, data) => {
  const url = `https://www.1694.io/en/learn/${path}`;
  const labels = {
    home: 'Home',
    learn: 'Learn',
    title: 'Connect',
    lead: 'Ask your app.',
  };
  expect(data('en', true, labels)?.['@graph']).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': url,
      url,
      name: 'Connect',
      description: 'Ask your app.',
      inLanguage: 'en',
      publisher: { '@id': lidoNation['@id'] },
      breadcrumb: { '@id': `${url}#breadcrumbs` },
    },
    lidoNation,
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumbs`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://www.1694.io/en',
        },
        { '@type': 'ListItem', position: 2, name: 'Connect', item: url },
      ],
    },
  ]);
  expect(data('de', false, labels)).toBeNull();
});

test('the roadmap is a page about the site, described by its title and lead', () => {
  const url = 'https://www.1694.io/en/roadmap';
  expect(
    roadmapData('en', true, { title: 'In the open', lead: 'What is new.' })?.[
      '@graph'
    ],
  ).toStrictEqual([
    {
      '@type': 'AboutPage',
      '@id': url,
      url,
      name: 'In the open',
      description: 'What is new.',
      inLanguage: 'en',
      publisher: { '@id': lidoNation['@id'] },
    },
    lidoNation,
  ]);
  expect(
    roadmapData('de', false, { title: 'Offen', lead: 'Was neu ist.' }),
  ).toBeNull();
});

test('an editorial page without a lead has no description', () => {
  const about = aboutDrepsData('en', {
    home: 'Home',
    learn: 'Learn',
    title: 'About DReps',
    lead: '',
  });
  const roadmap = roadmapData('en', true, { title: 'In the open', lead: '' });
  const nodes = [...(about?.['@graph'] ?? []), ...(roadmap?.['@graph'] ?? [])];
  expect(nodes.map((node) => node['@type'])).toEqual([
    'WebPage',
    'Organization',
    'BreadcrumbList',
    'DefinedTerm',
    'AboutPage',
    'Organization',
  ]);
  for (const node of nodes) expect(node).not.toHaveProperty('description');
});

const cipLabels = { home: 'Startseite', learn: 'Lernen' };
const cip: CipReaderState = {
  kind: 'ready',
  stale: false,
  document: {
    markdown: '',
    title: 'Governance',
    status: 'Active',
    created: '2022-11-18',
    commit: 'abc1234',
    changedAt: '2026-12-01T10:00:00Z',
    fetchedAt: '2026-12-02T10:00:00Z',
  },
};

test('the CIP reader describes the English document in every locale', () => {
  const graph = cipReaderData('de', cipLabels, cip, null);
  const [webpage, trail, article] = graph?.['@graph'] ?? [];
  expect(webpage).toMatchObject({
    name: CIP_NAME,
    inLanguage: 'en',
    breadcrumb: { '@id': trail['@id'] },
    mainEntity: { '@id': CIP_SOURCE },
  });
  expect(trail.itemListElement).toMatchObject([
    { name: 'Startseite' },
    { name: CIP_NAME },
  ]);
  expect(article).toEqual({
    '@type': 'TechArticle',
    '@id': CIP_SOURCE,
    url: CIP_SOURCE,
    headline: 'Governance',
    inLanguage: 'en',
    dateCreated: '2022-11-18',
    dateModified: '2026-12-01T10:00:00Z',
  });
  // The document is not published by the organisation behind 1694.io.
  expect(JSON.stringify(graph)).not.toContain('lidonation.com');
  expect(
    cipReaderData('en', cipLabels, { kind: 'error' }, conversation),
  ).toBeNull();
});

const pullRequest = 'https://github.com/cardano-foundation/CIPs/pull/380';
const conversation: HistoryPage = {
  page: 1,
  pageSize: 20,
  total: 753,
  comments: [
    {
      id: 'conversation:1',
      kind: 'conversation',
      author: 'alice',
      createdAt: '2022-11-20T18:10:31Z',
      body: 'Write to alice@example.com',
      url: `${pullRequest}#issuecomment-1`,
    },
    {
      id: 'review:2',
      kind: 'review',
      author: '[deleted]',
      createdAt: '2022-11-21T10:19:28Z',
      body: 'A remark on one line',
      url: `${pullRequest}#discussion_r2`,
      review: { path: 'CIP-1694/README.md', line: 3, originalLine: 3 },
    },
  ],
};

test('the CIP names its first comments by their GitHub address and author', () => {
  const graph = cipReaderData('de', cipLabels, cip, conversation);
  // Read back from the JSON, as a crawler does.
  const nodes = JSON.parse(JSON.stringify(graph))['@graph'];
  expect(nodes[2].comment).toStrictEqual([
    {
      '@type': 'Comment',
      '@id': `${pullRequest}#issuecomment-1`,
      url: `${pullRequest}#issuecomment-1`,
      datePublished: '2022-11-20T18:10:31Z',
      author: {
        '@type': 'Person',
        name: 'alice',
        url: 'https://github.com/alice',
      },
    },
    // The page says the account is gone, so there is no author to name.
    {
      '@type': 'Comment',
      '@id': `${pullRequest}#discussion_r2`,
      url: `${pullRequest}#discussion_r2`,
      datePublished: '2022-11-21T10:19:28Z',
    },
  ]);
});

test('a list graph gives each row its position, name and canonical address', () => {
  const list = {
    locale: 'de',
    path: '/dreps/list',
    query: 'page=2',
    indexable: true,
    name: 'DReps',
    inLanguage: 'de',
  } as const;
  const canonical = 'https://www.1694.io/de/dreps/list?page=2';
  const graph = listGraph({
    ...list,
    items: [
      { name: ' Ada ', path: '/dreps/drep1a' },
      { name: null, path: '/dreps/drep1b' },
      { name: ' ', path: '/dreps/drep1c' },
    ],
  });
  expect(graph?.['@graph']).toEqual([
    expect.objectContaining({
      '@type': 'CollectionPage',
      '@id': canonical,
      mainEntity: { '@id': `${canonical}#list` },
    }),
    {
      '@type': 'ItemList',
      '@id': `${canonical}#list`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Ada',
          url: 'https://www.1694.io/de/dreps/drep1a',
        },
        {
          '@type': 'ListItem',
          position: 2,
          url: 'https://www.1694.io/de/dreps/drep1b',
        },
        {
          '@type': 'ListItem',
          position: 3,
          url: 'https://www.1694.io/de/dreps/drep1c',
        },
      ],
    },
  ]);
  const items = [{ name: 'Ada', path: '/dreps/drep1a' }] as const;
  expect(listGraph({ ...list, items, indexable: false })).toBeNull();
  for (const unread of [[], null, undefined])
    expect(listGraph({ ...list, items: unread })).toBeNull();
});
