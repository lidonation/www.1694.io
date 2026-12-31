import { bech32 } from 'bech32';
import record from '../../fixtures/publicSeo.json';
import action from '../../fixtures/governance-action-route.json';
import actionList from '../../fixtures/governance-action-list.json';
import proposal from '../../fixtures/proposal-detail.json';
import grant from '../../fixtures/proposal-grant.json';
import constitution from '../../fixtures/constitution/preview-matched.json';
import english from '../../../messages/en.json';
import german from '../../../messages/de.json';
import {
  localNavigationPaths,
  responseViolations,
  type ResponseExpectation,
} from '../../support/publicSeoResponse';

// Deliberately independent of the application's canonical/query helpers.
const origin = 'https://www.1694.io';
const locales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const alternates = (path: string) =>
  locales.map((locale) => [locale, `${origin}/${locale}${path}`]);
const parse = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html');
const describedEntity = '/cardano-treasury-funded-entities/kijani-described';
const entityRecord = '/en/cardano-treasury-funded-entities/kijani-labs/record';
const entityWork =
  '/en/cardano-treasury-funded-entities/kijani-labs/body-of-work';
const group = '/cardano-mbos-groups/intersect';
const proposalPage = '/cardano-governance-proposals/20';
const grantPage = `/cardano-governance-proposals/${grant.record.id}`;
const votesPage = `/en/dreps/${record.id}/votes`;
const otherTabs = ['delegators', 'notes', 'timeline'].map(
  (tab) => `/en/dreps/${record.id}/${tab}`,
);
const unverifiedTabs = ['', '/votes', '/delegators', '/notes', '/timeline'].map(
  (tab) => `/en/dreps/${record.unverified.view}${tab}`,
);
const notePage = `/en/dreps/${record.id}/notes/1`;
const constitutionPath = '/learn/cardano-governance-constitution';
const actionTypesPath = '/learn/cardano-governance-action-types';
const [, enacted] = constitution.versions;
const constitutionComparison = `/en${constitutionPath}?from=interim&to=${enacted.id}`;
const survey = (index: number) =>
  `/cardano-governance-surveys/${'a'.repeat(64)}/${index}`;
const cases: { path: string; expected: ResponseExpectation }[] = [
  {
    path: '/en?utm_source=regression',
    expected: {
      status: 200,
      canonical: `${origin}/en`,
      indexable: true,
      description: true,
      languages: alternates(''),
    },
  },
  {
    path: '/de/dreps?utm_source=regression',
    expected: {
      status: 200,
      canonical: `${origin}/de/dreps`,
      indexable: true,
      description: true,
      languages: alternates('/dreps'),
    },
  },
  {
    path: '/en/roadmap',
    expected: {
      status: 200,
      canonical: `${origin}/en/roadmap`,
      indexable: true,
      description: true,
    },
  },
  // Its translations are unreviewed, so it must publish no markup.
  {
    path: '/de/roadmap',
    expected: {
      status: 200,
      canonical: `${origin}/de/roadmap`,
      indexable: false,
    },
  },
  {
    path: '/en/learn/ai-agents',
    expected: {
      status: 200,
      canonical: `${origin}/en/learn/ai-agents`,
      indexable: true,
      description: true,
    },
  },
  {
    path: '/en/learn/api',
    expected: {
      status: 200,
      canonical: `${origin}/en/learn/api`,
      indexable: true,
      description: true,
    },
  },
  // Its translations are unreviewed, so it must publish no markup.
  {
    path: '/de/learn/ai-agents',
    expected: {
      status: 200,
      canonical: `${origin}/de/learn/ai-agents`,
      indexable: false,
    },
  },
  {
    path: '/en/learn/cip-1694',
    expected: {
      status: 200,
      canonical: `${origin}/en/learn/cip-1694`,
      indexable: true,
      description: true,
      content: ['Abstract', 'a group of delegated representatives'],
    },
  },
  {
    path: `/en${actionTypesPath}`,
    expected: {
      status: 200,
      canonical: `${origin}/en${actionTypesPath}`,
      indexable: true,
      description: true,
    },
  },
  // Its translations are unreviewed, so it must publish no markup.
  {
    path: `/de${actionTypesPath}`,
    expected: {
      status: 200,
      canonical: `${origin}/de${actionTypesPath}`,
      indexable: false,
    },
  },
  {
    path: '/en/dreps/list',
    expected: {
      status: 200,
      canonical: `${origin}/en/dreps/list`,
      indexable: true,
      description: true,
      languages: alternates('/dreps/list'),
      content: ['Acceptance 山田 太郎'],
    },
  },
  {
    path: '/en/dreps/list?page=2&utm_source=regression',
    expected: {
      status: 200,
      canonical: `${origin}/en/dreps/list?page=2`,
      indexable: true,
      description: true,
      languages: alternates('/dreps/list?page=2'),
      content: ['Acceptance page 2 DRep 01'],
    },
  },
  {
    path: '/en/dreps/list?s=ada&utm_source=regression',
    expected: {
      status: 200,
      canonical: `${origin}/en/dreps/list?s=ada`,
      indexable: false,
      description: true,
    },
  },
  {
    path: `/en/dreps/${record.id}`,
    expected: {
      status: 200,
      canonical: `${origin}/en/dreps/${record.id}`,
      indexable: true,
      description: true,
      content: [
        record.profile.metadata.json_metadata.body.givenName,
        record.profile.metadata.json_metadata.body.bio,
      ],
    },
  },
  // Every page and filter shares the address of the first page.
  ...['', '?page=2', '?vote=yes'].map((query) => ({
    path: `${votesPage}${query}`,
    expected: {
      status: 200,
      canonical: `${origin}${votesPage}`,
      indexable: true,
    },
  })),
  // The metadata of the second DRep does not match its on-chain hash, so none of
  // its tabs may publish markup.
  ...[...otherTabs, ...unverifiedTabs].map((path) => ({
    path,
    expected: { status: 200, canonical: `${origin}${path}`, indexable: true },
  })),
  {
    path: `/en/cardano-governance-actions/${action.record.id}`,
    expected: {
      status: 200,
      canonical: `${origin}/en/cardano-governance-actions/${action.record.id}`,
      indexable: true,
      description: true,
      content: [action.record.title, action.record.anchor.abstract],
    },
  },
  {
    path: `/de/cardano-governance-actions/${action.record.id}`,
    expected: {
      status: 200,
      canonical: `${origin}/de/cardano-governance-actions/${action.record.id}`,
      indexable: false,
    },
  },
  {
    path: notePage,
    expected: {
      status: 200,
      canonical: `${origin}${notePage}`,
      indexable: true,
      description: true,
    },
  },
  // For delegators only, so it must publish no markup.
  {
    path: `/en/dreps/${record.id}/notes/99`,
    expected: {
      status: 200,
      canonical: `${origin}/en/dreps/${record.id}/notes/99`,
      indexable: false,
    },
  },
  {
    path: `/de${proposalPage}`,
    expected: {
      status: 200,
      canonical: `${origin}/de${proposalPage}`,
      indexable: true,
      description: true,
    },
  },
  {
    path: `/en${grantPage}`,
    expected: {
      status: 200,
      canonical: `${origin}/en${grantPage}`,
      indexable: true,
      description: true,
    },
  },
  {
    path: `/de${describedEntity}`,
    expected: {
      status: 200,
      canonical: `${origin}/de${describedEntity}`,
      indexable: true,
      description: true,
    },
  },
  ...[entityRecord, entityWork].map((path) => ({
    path,
    expected: {
      status: 200,
      canonical: `${origin}${path}`,
      indexable: true,
    },
  })),
  // 0 is an open survey, 1 has a document that does not match, 5 is sealed.
  ...[`/en${survey(0)}`, `/en${survey(1)}`, `/de${survey(5)}`].map((path) => ({
    path,
    expected: {
      status: 200,
      canonical: `${origin}${path}`,
      indexable: true,
    },
  })),
  // 4 does not exist. The others can never name a survey.
  ...[
    `/en${survey(4)}`,
    `/de${survey(4)}`,
    survey(4),
    `/en${survey(65536)}`,
    '/en/cardano-governance-surveys/not-a-hash/0',
  ].map((path) => ({ path, expected: { status: 404, indexable: false } })),
  // 2 could not be read, which says nothing about whether it exists.
  { path: `/en${survey(2)}`, expected: { status: 200, indexable: false } },
  {
    path: '/en/cardano-treasury-funded-entities/kijani-labs/dispute',
    expected: { status: 200, indexable: false },
  },
  {
    path: `/en${group}`,
    expected: {
      status: 200,
      canonical: `${origin}/en${group}`,
      indexable: true,
    },
  },
  {
    path: `/de${group}`,
    expected: {
      status: 200,
      canonical: `${origin}/de${group}`,
      indexable: false,
    },
  },
  {
    path: '/en/dreps/not-a-credential',
    expected: { status: 404, indexable: false },
  },
  {
    path: `/en/dreps/${record.missingId}`,
    expected: { status: 404, indexable: false },
  },
  {
    path: '/not-a-public-route-436',
    expected: { status: 404, indexable: false },
  },
  {
    path: '/de/not-a-public-route-436',
    expected: { status: 404, indexable: false },
  },
  { path: '/dreps/list?page=2', expected: { status: 200, indexable: false } },
  { path: '/en/analytics', expected: { status: 200, indexable: false } },
  ...[
    `/en${constitutionPath}`,
    `/de${constitutionPath}?version=interim`,
    constitutionComparison,
  ].map((path) => ({
    path,
    expected: {
      status: 200,
      canonical: `${origin}${path.split('?')[0]}`,
      indexable: true,
      description: true,
    },
  })),
  {
    path: '/en/voters/stake_test1uzr3hs7r7au7tlx5s3hzsm8v0qtdt5mnyefmrlve0n6akcs2gwjsc',
    expected: { status: 200, indexable: false },
  },
];

function webpageData(document: Document) {
  return Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
    (script) => JSON.parse(script.textContent ?? ''),
  );
}

const publisherId = 'https://www.lidonation.com/#organization';

// The publisher is the organisation the visitor sees in the footer.
function expectedPublisher(document: Document) {
  const link = document.querySelector(
    'footer a[href="https://www.lidonation.com"]',
  );
  return {
    '@type': 'Organization',
    '@id': publisherId,
    // The label comes before the decorative arrow.
    name: link?.firstChild?.textContent?.trim(),
    url: link?.getAttribute('href'),
    logo: 'https://www.lidonation.com/img/llogo-transparent.png',
  };
}

// Only the site's editorial pages name the publisher.
const editorialPaths = [
  '/en?utm_source=regression',
  '/de/dreps?utm_source=regression',
  '/en/roadmap',
  `/en${actionTypesPath}`,
  '/en/learn/ai-agents',
  '/en/learn/api',
];

// Match the name and the address, so a node without the shared `@id` is caught.
function expectNoPublisher(document: Document) {
  expect(JSON.stringify(webpageData(document))).not.to.match(/lido ?nation/i);
}

const breadcrumbCurrent = 'nav ol [aria-current="page"]';

// Raw HTML streams page content into hidden containers outside <main>, so
// compare against the markup rendered beside the JSON-LD script instead.
function pageRoot(
  document: Document,
  beside = 'script[type="application/ld+json"]',
) {
  let root = document.querySelector(beside)?.parentElement ?? null;
  while (root && !root.querySelector(breadcrumbCurrent)) {
    root = root.parentElement;
  }
  expect(root?.tagName, `page content beside ${beside}`).to.be.a('string');
  return root as Element;
}

// The loading page streams first, with a heading and a trail of its own.
function foundProposal(document: Document) {
  const article = document.querySelector('[data-proposal-state="found"]');
  expect(article?.tagName, 'the loaded proposal').to.equal('ARTICLE');
  return article as Element;
}

// Every page script holds one graph that starts with the page itself. Its
// address must be the one the page declares in its canonical link.
function expectedGraph(
  document: Document,
  page: Record<string, unknown>,
  ...nodes: Record<string, unknown>[]
) {
  const canonical = document
    .querySelector('link[rel="canonical"]')
    ?.getAttribute('href');
  return [
    {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', '@id': canonical, url: canonical, ...page },
        ...nodes,
      ],
    },
  ];
}

// Every visible level that has an address, in order. The last level is the page
// itself, so it carries the canonical address.
function expectedBreadcrumb(root: Element, canonical: string, label: string) {
  // A loading page or a phone trail may sit in the same HTML.
  const current = Array.from(root.querySelectorAll(breadcrumbCurrent)).find(
    (level) => level.textContent?.trim() === label,
  );
  expect(current?.tagName, `breadcrumb ending in ${label}`).to.be.a('string');
  const links = Array.from(
    current?.closest('ol')?.querySelectorAll('a') ?? [],
    (link) => ({
      name: link.textContent?.trim(),
      item: new URL(link.getAttribute('href') ?? '', origin).href,
    }),
  );
  expect(links[0]?.item).to.match(/^https:\/\/www\.1694\.io\/[a-z]{2}$/);
  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumbs`,
    itemListElement: [...links, { name: label, item: canonical }].map(
      (level, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        ...level,
      }),
    ),
  };
}

// Pages that describe only themselves and their breadcrumb: the last level, and
// how many levels have an address.
const actionPath = '/cardano-governance-actions';
const actionPage = `/en${actionPath}/${action.record.id}`;
const trails: Record<string, { label: string; levels: number }> = {
  [entityRecord]: { label: 'Kijani Labs', levels: 3 },
  [entityWork]: { label: 'Kijani Labs', levels: 3 },
  // Only the Profile tab describes the DRep.
  ...Object.fromEntries(
    otherTabs.map((path) => [
      path,
      {
        label: record.profile.metadata.json_metadata.body.givenName,
        levels: 3,
      },
    ]),
  ),
};

type VisibleRow = { name?: string; url: string };
const rowAddress = (link: Element) =>
  new URL(link.getAttribute('href') ?? '', origin);
const linkedRow = (link: Element): VisibleRow => {
  const { pathname } = rowAddress(link);
  return { name: link.textContent?.trim(), url: `${origin}${pathname}` };
};
// The API gives CIP-129 IDs; a DRep's own pages declare the CIP-105 form.
const canonicalDRep = (url: string) =>
  url.replace(/drep1y[a-z0-9]+/, (id) =>
    bech32.encode(
      'drep',
      bech32.toWords(bech32.fromWords(bech32.decode(id, 200).words).slice(-28)),
      200,
    ),
  );
const placeholders = [
  english.directory.list.nameNotLoaded,
  english.directory.list.noName,
  english.surveyList.untitled,
];

// Each public list: its visible rows, and the search on its page.
const listCases: {
  path: string;
  canonical?: string;
  label: string;
  search?: string;
  /** Its page has a counterpart in every language. */
  translated?: boolean;
  count: number;
  /** One link for each visible row; phone cards repeat the table's rows. */
  rows: string;
  row?: (link: Element) => VisibleRow;
}[] = [
  ...['', '?page=2'].map((query) => ({
    path: `/en/dreps/list${query}`,
    label: english.directory.title,
    search: '/dreps/list?s=',
    translated: true,
    count: 24,
    rows: 'table tbody a[data-drep-link]',
    row: (link: Element) => {
      const { name, url } = linkedRow(link);
      return { name, url: canonicalDRep(url.replace(/\/timeline$/, '')) };
    },
  })),
  {
    path: '/en/dreps/notes',
    label: english.globalNotes.title,
    count: 10,
    rows: '[data-global-notes] ol h3 a',
    row: (link) => {
      const { name, url } = linkedRow(link);
      return { name, url: canonicalDRep(url) };
    },
  },
  ...['', '?page=2'].map((query) => ({
    path: `/en${actionPath}${query}`,
    label: english.shell.onChain,
    search: `${actionPath}?q=`,
    count: 10,
    rows: 'table tbody a[data-action-detail-link]',
  })),
  {
    path: '/en/cardano-governance-proposals',
    canonical: `${origin}/en/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026`,
    label: english.proposalFrame.offChain,
    search: '/cardano-governance-proposals?search=',
    count: 2,
    rows: '[data-proposal-card] footer a[aria-label]',
    row: (link) => ({
      ...linkedRow(link),
      name: link
        .closest('[data-proposal-card]')
        ?.querySelector('h3')
        ?.textContent?.trim(),
    }),
  },
  {
    path: '/en/cardano-governance-surveys',
    label: english.surveyList.title,
    search: '/cardano-governance-surveys?q=',
    count: 2,
    rows: 'table tbody a',
  },
  {
    path: '/en/cardano-treasury-funded-entities',
    label: english.entityDirectory.title,
    search: '/cardano-treasury-funded-entities?q=',
    count: 24,
    rows: '[data-entity-grid] article a[href*="/cardano-treasury-funded-entities/"]',
    row: (link) => ({
      ...linkedRow(link),
      name: link
        .closest('article')
        ?.querySelector('header h2, header h3')
        ?.textContent?.trim(),
    }),
  },
  {
    path: '/en/cardano-mbos-groups',
    label: english.shell.mbos,
    search: '/cardano-mbos-groups?q=',
    count: 6,
    rows: '[data-mbo-grid] h3 a',
  },
  {
    path: '/en/sitemap',
    label: english.sitemapPage.title,
    count: 28,
    rows: 'section li a[href^="/"]',
  },
];

function check(path: string, expected: ResponseExpectation) {
  return cy
    .request<string>({
      url: path,
      failOnStatusCode: false,
      followRedirect: false,
      headers: { Accept: 'text/html' },
    })
    .then((response) => {
      expect(
        responseViolations(
          parse(response.body),
          response.status,
          response.headers,
          expected,
        ),
        path,
      ).to.deep.equal([]);
      expect(response.headers['content-type'], path).to.include('text/html');
      return response;
    });
}

describe('public SEO response regression gate', { retries: 0 }, () => {
  before(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__public-seo-fixture`, {
      enabled: true,
    });
    cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
      enabled: true,
    });
    cy.request(`${Cypress.expose('backendUrl')}/__global-notes-fixture`);
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id: record.missingId,
      status: 404,
    });
  });
  after(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__public-seo-fixture`, {
      enabled: false,
    });
    cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
      enabled: false,
    });
    cy.request(
      `${Cypress.expose('backendUrl')}/__global-notes-fixture?mode=off`,
    );
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id: record.missingId,
      status: 200,
    });
  });
  beforeEach(() => {
    const api = Cypress.expose('backendUrl');
    cy.intercept(
      'GET',
      `${api}/dreps/${record.lookupId}/voter`,
      record.profile,
    );
    cy.intercept(
      'GET',
      `${api}/dreps/${record.lookupId}/governance-participation`,
      {
        participation: 0,
        total_actions: 0,
        non_participation: 0,
        rate: null,
        reason: 'no_eligible_actions',
        window: { kind: 'since_registration', registration_epoch: 571 },
      },
    );
    cy.intercept('GET', `${api}/dreps/${record.id}/rationale-rate`, {
      snapshotEpoch: 612,
      verified: 0,
      votes: 0,
    });
    // The picture's address matters here, not its bytes: the avatar falls back.
    cy.intercept('GET', `${api}/dreps/media?*`, { statusCode: 404 });
    // The hydrated profile check only needs the published bio; the chart
    // can show its unavailable state.
    cy.intercept('GET', `${api}/analytics/dreps/${record.id}/voting-power*`, {
      statusCode: 503,
      body: {},
    });
    cy.intercept('GET', `${api}/dreps?*`, {
      fixture: 'directoryAcceptance.json',
    });
  });
  for (const { path, expected } of cases) {
    it(`checks initial HTTP source and metadata: ${path}`, () => {
      check(path, expected).then(({ body }) => {
        const document = parse(body);
        const data = webpageData(document);
        if (!editorialPaths.includes(path)) expectNoPublisher(document);
        if (path === '/en?utm_source=regression') {
          expect(
            document
              .querySelector('header .header-logo')
              ?.getAttribute('aria-label'),
          ).to.contain('1694.io');
          const title = document.querySelector('#home-title')?.textContent;
          expect(title).to.equal(english.homeOpening.title);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: title?.trim(),
                inLanguage: 'en',
                isPartOf: { '@id': `${origin}/#website` },
                publisher: { '@id': publisherId },
              },
              expectedPublisher(document),
              {
                '@type': 'WebSite',
                '@id': `${origin}/#website`,
                url: `${origin}/`,
                name: '1694.io',
                publisher: { '@id': publisherId },
              },
            ),
          );
        } else if (path === '/de/dreps?utm_source=regression') {
          const canonical = `${origin}/de/dreps`;
          const root = pageRoot(document);
          const heading = root.querySelector('h1');
          const lead = heading?.nextElementSibling?.textContent;
          expect(lead).to.equal(german.learn.aboutDreps.lead);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: heading?.textContent?.trim(),
                description: lead,
                inLanguage: 'de',
                publisher: { '@id': publisherId },
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': `${origin}/dreps#drep` },
              },
              expectedPublisher(document),
              expectedBreadcrumb(
                root,
                canonical,
                german.learn.aboutDreps.title,
              ),
              {
                '@type': 'DefinedTerm',
                '@id': `${origin}/dreps#drep`,
                name: 'DRep',
                description: lead,
              },
            ),
          );
        } else if (path === '/en/roadmap') {
          const heading = Array.from(document.querySelectorAll('h1')).find(
            (title) => title.textContent === english.roadmapPage.title,
          );
          const lead = heading?.nextElementSibling?.textContent;
          expect(lead).to.equal(english.roadmapPage.lead);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                '@type': 'AboutPage',
                name: heading?.textContent,
                description: lead,
                inLanguage: 'en',
                publisher: { '@id': publisherId },
              },
              expectedPublisher(document),
            ),
          );
        } else if (path === `/en${actionTypesPath}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${actionTypesPath}`;
          const root = pageRoot(document);
          const heading = root.querySelector('h1');
          const name = heading?.textContent;
          const definitions = Array.from(
            root.querySelectorAll('article section[id]'),
            (section) => ({
              '@type': 'CategoryCode',
              '@id': `${id}#${section.id}`,
              name: section.querySelector('h2')?.textContent,
              description: Array.from(
                section.querySelectorAll('p, dd'),
                (part) => part.textContent,
              ).join(' '),
              url: `${canonical}#${section.id}`,
            }),
          );
          expect(definitions, 'visible definitions').to.have.length(7);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                description: heading?.nextElementSibling?.textContent,
                inLanguage: 'en',
                publisher: { '@id': publisherId },
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': `${id}#types` },
              },
              expectedPublisher(document),
              expectedBreadcrumb(
                root,
                canonical,
                english.actionTypesPage.title,
              ),
              {
                '@type': 'CategoryCodeSet',
                '@id': `${id}#types`,
                name,
                hasCategoryCode: definitions,
              },
            ),
          );
        } else if (path === '/en/learn/ai-agents' || path === '/en/learn/api') {
          const canonical = `${origin}${path}`;
          const messages =
            path === '/en/learn/api' ? english.apiDocsPage : english.agentsPage;
          const root = pageRoot(document);
          // The loading page streams first, with a heading of its own.
          const heading = Array.from(root.querySelectorAll('h1')).find(
            (title) => title.textContent === messages.title,
          );
          const lead = heading?.nextElementSibling?.textContent;
          expect(lead).to.equal(messages.lead);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: heading?.textContent?.trim(),
                description: lead,
                inLanguage: 'en',
                publisher: { '@id': publisherId },
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
              },
              expectedPublisher(document),
              expectedBreadcrumb(root, canonical, messages.title),
            ),
          );
        } else if (path === '/en/learn/cip-1694') {
          const canonical = `${origin}/en/learn/cip-1694`;
          // The script streams with the comments, apart from the reader.
          const root = pageRoot(document, '[data-cip-source]');
          const source = root.querySelector('[data-cip-source]');
          const href = source
            ?.querySelector('a[href$="/CIP-1694/README.md"]')
            ?.getAttribute('href');
          const times = source?.querySelectorAll('time');
          expect(href).to.be.a('string');
          expect(times).to.have.length(3);
          // Each comment in the server HTML, with the author it shows.
          const comments = Array.from(
            document.querySelectorAll('article[id^="cip-history-"]'),
            (article) => {
              const [author, original] = article.querySelectorAll('a');
              const url = original?.getAttribute('href');
              return {
                '@type': 'Comment',
                '@id': url,
                url,
                datePublished: original
                  ?.querySelector('time')
                  ?.getAttribute('datetime'),
                author: {
                  '@type': 'Person',
                  name: author?.textContent,
                  url: author?.getAttribute('href'),
                },
              };
            },
          );
          expect(comments).to.have.length(20);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: root.querySelector('h1')?.textContent?.trim(),
                inLanguage: 'en',
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': href },
              },
              expectedBreadcrumb(root, canonical, 'CIP-1694'),
              {
                '@type': 'TechArticle',
                '@id': href,
                url: href,
                headline: root.querySelector('h1 + p')?.textContent?.trim(),
                inLanguage: 'en',
                dateCreated: times?.[0].getAttribute('datetime'),
                dateModified: times?.[1].getAttribute('datetime'),
                comment: comments,
              },
            ),
          );
        } else if (path === `/en/dreps/${record.id}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}/dreps/${record.lookupId}#drep`;
          const name = document
            .querySelector('[data-profile-frame] h1')
            ?.textContent?.trim();
          // The avatar, the links and the biography the visitor sees.
          const profile = document.querySelector('[data-profile-kind="drep"]');
          const link = profile?.querySelector(
            `[data-profile-cards] a[href="https://drep.example/about"]`,
          );
          const trail = expectedBreadcrumb(
            document.body,
            canonical,
            name ?? '',
          );
          expect(trail.itemListElement).to.have.length(3);
          const bio = record.profile.metadata.json_metadata.body.bio;
          expect(
            profile?.querySelector('[data-profile-statements]')?.textContent,
          ).to.contain(bio);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                '@type': 'ProfilePage',
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              trail,
              {
                '@type': 'Person',
                '@id': id,
                name,
                description: bio,
                image: profile
                  ?.querySelector('[data-drep-avatar] img')
                  ?.getAttribute('src'),
                identifier: record.id,
                // The ipfs:// reference is shown as text, not as a link.
                sameAs: [link?.getAttribute('href')],
              },
            ),
          );
        } else if (path.startsWith(votesPage)) {
          const canonical = expected.canonical ?? '';
          const drep = `${origin}/dreps/${record.lookupId}`;
          const root = pageRoot(document);
          // The loading page streams first, with a heading of its own.
          const name =
            document
              .querySelector('[data-profile-frame] h1')
              ?.textContent?.trim() ?? '';
          const { vote } = english.governanceReference;
          const choices = new Map([
            [vote.yes, 'Yes'],
            [vote.no, 'No'],
            [vote.abstain, 'Abstain'],
          ]);
          const cards = Array.from(
            root.querySelectorAll('[data-votes-results] article'),
            (card) => {
              const id = card.id.replace(/^action-/, '');
              const top = card.querySelector('.reference-top');
              return {
                '@type': 'VoteAction',
                '@id': `${drep}/votes#vote-${id}`,
                agent: { '@id': `${drep}#drep` },
                object: { '@id': `${origin}${actionPath}/${id}#action` },
                actionOption: choices.get(
                  top?.querySelector('li')?.textContent?.trim() ?? '',
                ),
                endTime: top?.querySelector('time')?.getAttribute('datetime'),
              };
            },
          );
          const cast = cards.filter(({ actionOption }) => actionOption);
          // Some of the five rows have no vote, and later pages have votes too.
          expect(cards).to.have.length(5);
          expect(cast).to.have.length.within(1, 4);
          expect(data).to.have.length(1);
          const [{ '@graph': graph }] = data;
          const votes = graph.slice(2).map((node: { endTime: string }) => ({
            ...node,
            // The page writes the same instant with milliseconds.
            endTime: new Date(node.endTime).toISOString(),
          }));
          expect(votes).to.deep.equal(path === votesPage ? cast : []);
          expect([{ ...data[0], '@graph': graph.slice(0, 2) }]).to.deep.equal(
            expectedGraph(
              document,
              { name, breadcrumb: { '@id': `${canonical}#breadcrumbs` } },
              expectedBreadcrumb(root, canonical, name),
            ),
          );
        } else if (path === `/de${describedEntity}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${describedEntity}#entity`;
          // The logo sits beside the heading, the rest in the Identity section.
          const heading = document.querySelector('h1[translate="no"]');
          const name = heading?.textContent?.trim();
          const logo = heading
            ?.closest('header')
            ?.querySelector('[data-entity-tile="logo"]')
            ?.getAttribute('src');
          const identity = document.querySelector(
            '[data-entity-section="identity"]',
          );
          const [website, ...profiles] = Array.from(
            identity?.querySelectorAll('a') ?? [],
            (link) => link.getAttribute('href'),
          );
          const trail = expectedBreadcrumb(
            document.body,
            canonical,
            name ?? '',
          );
          expect(trail.itemListElement).to.have.length(3);
          expect(logo).to.be.a('string');
          expect(profiles).to.have.length(2);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              trail,
              {
                '@type': 'Organization',
                '@id': id,
                name,
                description: identity
                  ?.querySelector('p[lang="und"]')
                  ?.textContent?.trim(),
                logo: {
                  '@type': 'ImageObject',
                  url: new URL(logo ?? '', origin).href,
                },
                url: website,
                sameAs: profiles,
              },
            ),
          );
        } else if (path === `/en${group}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${group}#group`;
          const root = pageRoot(document);
          const identity = root.querySelector('h1')?.closest('[role="group"]');
          const name = identity?.querySelector('h1')?.textContent?.trim();
          const logo = identity?.querySelector('img')?.getAttribute('src');
          expect(logo).to.be.a('string');
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                inLanguage: 'en',
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(root, canonical, name ?? ''),
              {
                '@type': 'Organization',
                '@id': id,
                name,
                description: identity
                  ?.querySelector('p[lang="en"]')
                  ?.textContent?.trim(),
                logo: {
                  '@type': 'ImageObject',
                  url: new URL(logo ?? '', origin).href,
                },
                url: identity?.querySelector('a')?.getAttribute('href'),
              },
            ),
          );
        } else if (path === `/de${proposalPage}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${proposalPage}#proposal`;
          const root = foundProposal(document);
          const name = root.querySelector('h1')?.textContent?.trim();
          // The page shows an amount, but only the one that was asked for.
          expect(root.textContent).to.match(/1[.,]200/);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(root, canonical, proposal.record.title),
              { '@type': 'CreativeWork', '@id': id, name },
            ),
          );
        } else if (path === `/en${grantPage}`) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${grantPage}#proposal`;
          const root = foundProposal(document);
          const name = root.querySelector('h1')?.textContent?.trim();
          const fact = (label: string) =>
            Array.from(root.querySelectorAll('dt'))
              .find((term) => term.textContent?.trim() === label)
              ?.nextElementSibling?.textContent?.trim();
          const entity = root
            .querySelector('header a[href*="treasury-funded-entities"]')
            ?.getAttribute('href')
            ?.replace(/^\/en/, '');
          expect(root.textContent).to.contain(
            `Awarded by ${grant.record.grant.committee}`,
          );
          expect(fact('Awarded')).to.contain('70,000');
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(root, canonical, grant.record.title),
              {
                '@type': 'CreativeWork',
                '@id': id,
                name,
                creator: { '@id': `${origin}${entity}#entity` },
                mentions: { '@id': `${origin}${group}#group` },
                funding: {
                  '@type': 'MonetaryGrant',
                  name: fact('Programme')?.split(' · ')[0],
                  funder: {
                    '@type': 'Organization',
                    name: grant.record.grant.committee,
                  },
                  fundedItem: fact('Grantee'),
                  amount: {
                    '@type': 'MonetaryAmount',
                    currency: 'ADA',
                    value: 70000,
                  },
                },
              },
            ),
          );
        } else if (path === notePage) {
          const canonical = expected.canonical ?? '';
          const author = `${origin}/dreps/${record.lookupId}`;
          const root = pageRoot(document);
          const article = root.querySelector('article');
          const name = article?.querySelector('h1')?.textContent?.trim();
          const times = Array.from(
            article?.querySelectorAll('header time') ?? [],
            (time) => time.getAttribute('datetime'),
          );
          const tags = Array.from(
            article?.querySelectorAll('[aria-labelledby="note-tags"] li') ?? [],
            (tag) => tag.textContent?.trim(),
          );
          expect(times).to.have.length(2);
          expect(tags).to.have.length(2);
          const trail = expectedBreadcrumb(root, canonical, name ?? '');
          expect(trail.itemListElement).to.have.length(5);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                inLanguage: 'en',
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': `${author}/notes/1#note` },
              },
              trail,
              {
                '@type': 'Article',
                '@id': `${author}/notes/1#note`,
                headline: name,
                author: { '@id': `${author}#drep` },
                datePublished: times[0],
                dateModified: times[1],
                inLanguage: article?.querySelector('h1')?.getAttribute('lang'),
                keywords: tags,
              },
            ),
          );
        } else if (
          expected.indexable &&
          path.includes('/cardano-governance-surveys/')
        ) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${path.replace(/^\/\w+/, '')}#survey`;
          const root = pageRoot(document);
          const heading = root.querySelector('h1');
          const name = heading?.textContent?.trim();
          const messages = path.startsWith('/de') ? german : english;
          const description = heading?.nextElementSibling?.textContent?.trim();
          const closes = root
            .querySelector('dl time')
            ?.getAttribute('datetime');
          // "1. Should we continue?"; a question we cannot read has no prompt.
          const hasPart = Array.from(root.querySelectorAll('ol h3')).flatMap(
            (question) => {
              const [, number, prompt] =
                question.textContent?.match(/^(\d+)\. (.+)$/) ?? [];
              return prompt
                ? [{ '@type': 'Question', position: +number, name: prompt }]
                : [];
            },
          );
          // Only the sealed survey has a description and a closing date.
          const sealed = path.endsWith('/5');
          expect(Boolean(description), 'description').to.equal(sealed);
          expect(Boolean(closes), 'closing date').to.equal(sealed);
          expect(hasPart, 'visible prompts').to.have.length(
            { 0: 1, 1: 0, 5: 2 }[path.at(-1) ?? ''] ?? -1,
          );
          const responses = root
            .querySelector('a[href$="/responses.csv"]')
            ?.getAttribute('href');
          const licence = root
            .querySelector('a[href*="creativecommons.org"]')
            ?.getAttribute('href');
          expect(responses, 'download link').to.match(/^https?:\/\//);
          expect(licence, 'licence beside the download').to.be.a('string');
          const file = (contentUrl?: string) => ({
            '@type': 'DataDownload',
            encodingFormat: 'text/csv',
            contentUrl,
          });
          const dataset = {
            '@type': 'Dataset',
            '@id': id.replace('#survey', '#dataset'),
            name: `Survey results: ${name}`,
            description: english.surveyDetail.datasetDescription.replace(
              '{title}',
              name ?? '',
            ),
            license: licence,
            isBasedOn: { '@id': id },
            distribution: [
              file(responses ?? ''),
              // The browser adds the tally link once it has read the result.
              file(responses?.replace('responses.csv', 'tally.csv')),
            ],
          };
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(root, canonical, messages.surveyDetail.survey),
              {
                '@type': 'CreativeWork',
                '@id': id,
                name,
                ...(description && { description }),
                ...(closes && { expires: closes }),
                ...(hasPart.length && { hasPart }),
              },
              ...(sealed ? [] : [dataset]),
            ),
          );
        } else if (path === actionPage) {
          const canonical = expected.canonical ?? '';
          const id = `${origin}${actionPath}/${action.record.id}#action`;
          const detail = document.querySelector(
            '[data-governance-action-detail]',
          );
          const name = detail?.querySelector('h1')?.textContent?.trim();
          const badges = Array.from(
            detail?.querySelectorAll('[data-action-badges] > *') ?? [],
            (badge) => badge.textContent?.trim(),
          );
          // The page shows the submission day and the whole action ID.
          expect(detail?.textContent).to.contain('July 18, 2025');
          expect(
            detail?.querySelector('[data-action-side]')?.textContent,
          ).to.contain(action.record.id);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(
                pageRoot(document),
                canonical,
                action.record.title,
              ),
              {
                '@type': 'Legislation',
                '@id': id,
                name,
                identifier: action.record.id,
                abstract: detail
                  ?.querySelector('[data-action-main] [data-user-content]')
                  ?.textContent?.trim(),
                datePublished: '2025-07-18T00:00:00.000Z',
                legislationIdentifier: action.record.id,
                // The badge links to the definition the markup points at.
                legislationType: {
                  '@type': 'CategoryCode',
                  '@id': `${origin}${detail
                    ?.querySelector('[data-action-badges] a')
                    ?.getAttribute('href')
                    ?.replace(/^\/en/, '')}`,
                  name: badges[0],
                },
                legislationJurisdiction: 'Cardano',
                creativeWorkStatus: badges[1],
              },
            ),
          );
        } else if (path === constitutionComparison) {
          // The loading page streams first, with a heading of its own.
          expect(
            Array.from(document.querySelectorAll('h1'), (h1) => h1.textContent),
          ).to.include(english.constitution.reader.compareTitle);
          expect(data).to.deep.equal([]);
        } else if (path.includes(constitutionPath)) {
          const canonical = expected.canonical ?? '';
          const interim = path.endsWith('?version=interim');
          const messages = interim ? german : english;
          const id = `${origin}${constitutionPath}?version=${interim ? 'interim' : enacted.id}#constitution`;
          const root = pageRoot(document);
          const card = root.querySelector('.constitution-card');
          expect(card?.textContent).to.contain(
            messages.constitution.reader[interim ? 'stInterim' : 'stInForce'],
          );
          const hasPart = Array.from(
            root.querySelectorAll('.cip-markdown h3[id]'),
            (heading) => ({
              '@type': 'Legislation',
              name: heading.textContent?.trim(),
            }),
          );
          expect(hasPart, 'visible articles').to.have.length(1);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: root.querySelector('h1')?.textContent?.trim(),
                inLanguage: 'en',
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
                mainEntity: { '@id': id },
              },
              expectedBreadcrumb(root, canonical, messages.shell.constitution),
              {
                '@type': 'Legislation',
                '@id': id,
                name: card?.querySelector('dd [lang="en"]')?.textContent,
                // The enacted version has no number, only a governance action.
                ...(interim && { version: 'interim' }),
                url: card
                  ?.querySelector('a[href^="https://ipfs.2lovelaces.com/cid/"]')
                  ?.getAttribute('href'),
                identifier: {
                  '@type': 'PropertyValue',
                  propertyID: 'blake2b-256',
                  value: card?.querySelector('code.type-mono-small')
                    ?.textContent,
                },
                inLanguage: 'en',
                legislationJurisdiction: 'Cardano',
                legislationLegalForce: `https://schema.org/${interim ? 'NotInForce' : 'InForce'}`,
                hasPart,
              },
            ),
          );
        } else if (path.startsWith('/en/dreps/list') && expected.indexable) {
          // The list cases below compare it with the visible rows.
          expect(data).to.have.length(1);
        } else if (trails[path]) {
          const { label, levels } = trails[path];
          const canonical = expected.canonical ?? '';
          const trail = expectedBreadcrumb(
            pageRoot(document),
            canonical,
            label,
          );
          expect(trail.itemListElement).to.have.length(levels);
          expect(data).to.deep.equal(
            expectedGraph(
              document,
              {
                name: label,
                breadcrumb: { '@id': `${canonical}#breadcrumbs` },
              },
              trail,
            ),
          );
        } else {
          expect(data).to.deep.equal([]);
        }
      });
      if (expected.status === 404) {
        cy.request({
          method: 'HEAD',
          url: path,
          failOnStatusCode: false,
          followRedirect: false,
        })
          .its('status')
          .should('equal', 404);
      }
    });
  }
  describe('lists', () => {
    const proposalFrame = (enabled: boolean) =>
      cy.request(
        'POST',
        `${Cypress.expose('backendUrl')}/__proposal-frame-fixture`,
        { enabled },
      );
    const actionListFixture = (state: object) =>
      cy.request(
        'POST',
        `${Cypress.expose('backendUrl')}/__action-list-fixture`,
        state,
      );
    before(() => proposalFrame(true));
    // Also after a failed check, so the next spec reads the usual list.
    after(() => {
      proposalFrame(false);
      actionListFixture({});
    });

    for (const {
      path,
      canonical = `${origin}${path}`,
      label,
      search,
      translated,
      count,
      rows: selector,
      row = linkedRow,
    } of listCases)
      it(`describes the visible rows of ${path}`, () => {
        check(path, {
          status: 200,
          indexable: true,
          canonical,
          ...(translated && { languages: alternates(path.slice(3)) }),
        }).then(({ body }) => {
          const document = parse(body);
          // Two sitemap links open the DRep directory; a list gives it once.
          const rows = Array.from(
            document.querySelectorAll(selector),
            row,
          ).filter(
            ({ url }, index, all) =>
              all.findIndex((other) => other.url === url) === index,
          );
          expect(rows, 'visible rows').to.have.length(count);
          const trail =
            path === '/en/sitemap'
              ? undefined
              : expectedBreadcrumb(document.body, canonical, label);
          const [data, ...others] = webpageData(document);
          expect(others).to.deep.equal([]);
          const heading = Array.from(document.querySelectorAll('h1'), (h1) =>
            h1.textContent?.trim(),
          );
          const [webpage, ...nodes] = data['@graph'];
          expect(heading).to.include(webpage.name);
          expect(webpage).to.deep.equal({
            '@type': 'CollectionPage',
            '@id': canonical,
            url: canonical,
            name: webpage.name,
            inLanguage: 'en',
            ...(trail && { breadcrumb: { '@id': trail['@id'] } }),
            mainEntity: { '@id': `${canonical}#list` },
            ...(search && {
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${origin}/en${search}{search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            }),
          });
          expect(nodes).to.deep.equal([
            ...(trail ? [trail] : []),
            {
              '@type': 'ItemList',
              '@id': `${canonical}#list`,
              itemListElement: rows.map(({ name, url }, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                // A placeholder is not a name.
                ...(name && !placeholders.includes(name) && { name }),
                url,
              })),
            },
          ]);
          expectNoPublisher(document);
        });
      });

    for (const [path, canonical = path] of [
      ['/en/dreps/list?s=ada'],
      [`/en${actionPath}?status=voting`],
      [
        '/en/cardano-governance-proposals?search=ada',
        '/en/cardano-governance-proposals?search=ada&group=intersect&cycle=cardano-budget-2026',
      ],
      ['/en/cardano-governance-surveys?status=open'],
      ['/en/cardano-treasury-funded-entities?q=kijani'],
      ['/en/cardano-mbos-groups?kind=dao', '/en/cardano-mbos-groups'],
      ['/de/sitemap'],
    ])
      it(`does not describe the list at ${path}`, () => {
        check(path, {
          status: 200,
          indexable: false,
          canonical: `${origin}${canonical}`,
        }).then(({ body }) =>
          expect(webpageData(parse(body))).to.deep.equal([]),
        );
      });

    for (const [name, state] of [
      ['empty', { empty: true }],
      ['failed', { status: 503 }],
    ] as const)
      it(`does not describe an action list that is ${name}`, () => {
        actionListFixture(state);
        check(`/en${actionPath}`, {
          status: 200,
          indexable: false,
          canonical: `${origin}/en${actionPath}`,
        }).then(({ body }) =>
          expect(webpageData(parse(body))).to.deep.equal([]),
        );
      });
  });

  // The mock backend stores a rendered card for the first action only. Rendered
  // cards are per language; English has no suffix.
  const cards = (locale: string) => [
    {
      name: 'rendered card',
      path: `${actionPath}/${action.record.id}`,
      image: `/og/governance-action/${action.record.id}/${action.ogImageHash}${locale === 'en' ? '' : `.${locale}`}.png`,
    },
    {
      name: 'fallback card',
      path: `${actionPath}/${actionList.data[1].id}`,
      image: '/og/1694-default.png',
    },
    {
      name: 'votes page card',
      path: `${actionPath}/${action.record.id}/votes`,
      image: '/og/1694-default.png',
    },
  ];
  for (const locale of locales)
    for (const { name, path, image } of cards(locale))
      it(`links the governance action ${name} on the site origin in ${locale}`, () => {
        cy.request<string>(`/${locale}${path}`).then(({ body }) => {
          const document = parse(body);
          expectNoPublisher(document);
          const contents = (selector: string) =>
            Array.from(document.querySelectorAll(selector), (node) =>
              node.getAttribute('content'),
            );
          const url = `${origin}${image}`;
          expect(contents('meta[property="og:image"]')).to.deep.equal([url]);
          expect(contents('meta[name="twitter:image"]')).to.deep.equal([url]);
          // The site name ends the title exactly once.
          expect(document.title).to.match(/\S \| 1694\.io$/);
          expect(document.title.split(' | 1694.io')).to.have.length(2);
        });
      });

  for (const { name, path, status } of [
    {
      name: 'an action that does not exist',
      path: `/en${actionPath}/${action.unknownId}`,
      status: 404,
    },
    {
      name: 'an action that could not be read',
      path: `/en${actionPath}/${action.unavailableId}`,
      status: 503,
    },
  ])
    it(`does not describe the governance action on ${name}`, () => {
      cy.request<string>({ url: path, failOnStatusCode: false }).then(
        (response) => {
          expect(response.status).to.equal(status);
          expect(webpageData(parse(response.body))).to.deep.equal([]);
        },
      );
    });

  for (const { name, index, text } of [
    {
      name: 'does not exist',
      index: 4,
      text: english.surveyDetail.notFoundBody,
    },
    {
      name: 'could not be read',
      index: 2,
      text: english.surveyDetail.unavailable,
    },
  ])
    it(`publishes no markup for a survey that ${name}`, () => {
      cy.request<string>({
        url: `/en${survey(index)}`,
        failOnStatusCode: false,
      }).then(({ body }) => {
        const document = parse(body);
        expect(document.body.textContent).to.contain(text);
        expect(webpageData(document)).to.deep.equal([]);
      });
    });

  for (const { name, path, heading, api, comment } of [
    {
      name: 'budget proposal',
      path: '/en/cardano-governance-proposals/20',
      heading: proposal.record.title,
      api: '/actions-proposals/20/comments',
      comment: record.comments.proposal.data[0].attributes.comment_text,
    },
    {
      name: 'DRep note',
      path: notePage,
      heading: 'Public governance note',
      api: '/comments/1/note',
      comment: record.comments.note.comments[0].content,
    },
  ])
    it(`names no site publisher and no comments on a ${name}`, () => {
      // There is a comment to send, or its absence below would prove nothing.
      cy.request(`${Cypress.expose('backendUrl')}${api}`)
        .its('body')
        .then((body) => expect(JSON.stringify(body)).to.contain(comment));
      cy.request<string>(path).then(({ body }) => {
        const document = parse(body);
        // An error page would pass the publisher check for the wrong reason.
        // The loading heading comes first in the streamed HTML.
        const headings = Array.from(
          document.querySelectorAll('h1'),
          (node) => node.textContent,
        );
        expect(headings).to.include(heading);
        expectNoPublisher(document);
        // Its comments load in the browser, so the markup may not have any.
        expect(body).not.to.contain(comment);
        expect(JSON.stringify(webpageData(document))).not.to.contain(
          '"Comment"',
        );
      });
    });

  for (const locale of ['en', 'de']) {
    it(`checks hydrated metadata and every local global href in ${locale}`, () => {
      const expected: ResponseExpectation = {
        status: 200,
        indexable: true,
        canonical: `${origin}/${locale}`,
        description: true,
        languages: alternates(''),
      };
      check(`/${locale}`, expected).then((raw) => {
        cy.visit(`/${locale}`);
        cy.get('main').should('be.visible');
        // The header marks itself once React has hydrated it, so the DOM read
        // below is the hydrated document, not the server HTML.
        cy.get('header[data-header-hydrated=true]').should('exist');
        cy.document().then((document) => {
          const address = `${Cypress.config('baseUrl')}/${locale}`;
          expect(
            responseViolations(document, raw.status, raw.headers, expected),
          ).to.deep.equal([]);
          const failures: string[] = [];
          for (const path of localNavigationPaths(document, address, locale)) {
            cy.request({
              url: path,
              failOnStatusCode: false,
              followRedirect: false,
            }).then((response) => {
              if (response.status !== 200)
                failures.push(`${path}: HTTP ${response.status}`);
            });
          }
          cy.then(() =>
            expect(failures, 'dead global hrefs').to.deep.equal([]),
          );
        });
      });
    });
  }
  for (const path of [
    '/_next/static/chunks/missing-0123456789abcdef.js',
    '/images/missing.png',
  ])
    it(`lets no cache keep the 404 for the missing file ${path}`, () => {
      cy.request({ url: path, failOnStatusCode: false }).then(
        ({ status, headers }) => {
          expect(status).to.equal(404);
          expect(headers['cache-control']).to.equal('no-store');
        },
      );
    });
  it('publishes no markup on the votes page, which a header keeps out of search', () => {
    cy.request<string>(
      `/en/cardano-governance-actions/${action.record.id}/votes`,
    ).then(({ body, headers }) => {
      expect(headers['x-robots-tag']).to.contain('noindex');
      expect(webpageData(parse(body))).to.deep.equal([]);
    });
  });
  it('keeps published record content and localized crawlable directory links after hydration', () => {
    cy.visit(`/en/dreps/${record.id}`);
    cy.contains(
      'main p',
      record.profile.metadata.json_metadata.body.bio,
    ).should('be.visible');
    cy.visit('/de/dreps/list');
    cy.get(`main a[href="/de/dreps/${record.id}/timeline"]`).should(
      'be.visible',
    );
  });
});
