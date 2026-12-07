import record from '../../fixtures/publicSeo.json';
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
  {
    path: '/de/learn/cardano-governance-constitution?version=interim',
    expected: {
      status: 200,
      canonical: `${origin}/de/learn/cardano-governance-constitution`,
      indexable: true,
      description: true,
    },
  },
  {
    path: '/en/voters/stake_test1uzr3hs7r7au7tlx5s3hzsm8v0qtdt5mnyefmrlve0n6akcs2gwjsc',
    expected: { status: 200, indexable: false },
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
    cy.request('POST', `${Cypress.expose('backendUrl')}/__profile-fixture`, {
      id: record.missingId,
      status: 404,
    });
  });
  after(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__public-seo-fixture`, {
      enabled: false,
    });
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
    cy.intercept('GET', `${api}/dreps?*`, {
      fixture: 'directoryAcceptance.json',
    });
  });
  for (const { path, expected } of cases) {
    it(`checks initial HTTP source and metadata: ${path}`, () => {
      check(path, expected);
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
        // Switching theme only works once React handlers are attached, so the
        // DOM read below is the hydrated document, not the server HTML.
        const label = (locale === 'en' ? english : german).shell.theme;
        cy.get(`button[aria-label^="${label}:"]`).click();
        cy.get('[role="menuitemradio"]').first().click();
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
