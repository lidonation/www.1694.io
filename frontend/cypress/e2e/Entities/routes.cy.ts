import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';
import {
  setThemePreference,
  stubAccountReads,
  stubDRepSession,
} from '../../support/accountFixtures';

const entityRoot = '/cardano-treasury-funded-entities';
const entityLocales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const entitySuffixes = [
  '',
  '/kijani-labs',
  '/kijani-labs/record',
  '/kijani-labs/edit',
  '/kijani-labs/wallets',
  '/kijani-labs/claim',
  '/kijani-labs/dispute',
];

describe('entity routing infrastructure (#501)', () => {
  for (const locale of entityLocales) {
    it(`${locale}: the profile answers from its lookup (#504)`, () => {
      for (const method of ['GET', 'HEAD']) {
        const at = (slug: string) =>
          cy.request({
            method,
            url: `/${locale}${entityRoot}/${slug}?ref=list`,
            failOnStatusCode: false,
            followRedirect: false,
          });
        at('kijani-labs').its('status').should('equal', 200);
        at('old-kijani').then((response) => {
          expect(response.status).to.equal(308);
          expect(
            new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            ).pathname,
          ).to.equal(`/${locale}${entityRoot}/kijani-labs`);
        });
        for (const [slug, status, state] of [
          ['nobody', 404, 'not-found'],
          ['broken', 503, 'failed'],
        ] as const)
          at(slug).then((response) => {
            expect(response.status).to.equal(status);
            expect(response.headers['x-robots-tag']).to.contain('noindex');
            if (method === 'GET')
              expect(
                new DOMParser()
                  .parseFromString(response.body, 'text/html')
                  .querySelector(`[data-entity-state="${state}"]`),
              ).not.to.equal(null);
          });
      }
    });
  }
  for (const prefix of ['', ...entityLocales.map((locale) => `/${locale}`)]) {
    it(`${prefix || 'bare'}: permanent redirects preserve every path and query for GET and HEAD`, () => {
      for (const suffix of [
        ...entitySuffixes,
        '/unknown/deep/path',
        '/logo.svg',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          const query =
            '?q=Kijani%20%26%20friends&kind=company&profile=claimed&page=3&q=again';
          cy.request({
            method,
            url: `${prefix}/cardano-funded-entities${suffix}${query}`,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(308);
            const location = new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            );
            expect(location.pathname).to.equal(
              `${prefix}${entityRoot}${suffix}`,
            );
            expect([...location.searchParams]).to.deep.equal([
              ...new URLSearchParams(query),
            ]);
          });
        }
      }
    });
  }
  for (const locale of entityLocales) {
    it(`${locale}: every unbuilt page returns a noindex 404 rather than a placeholder`, () => {
      for (const suffix of [
        ...entitySuffixes.filter(
          (suffix) =>
            suffix !== '' &&
            suffix !== '/kijani-labs' &&
            suffix !== '/kijani-labs/record' &&
            suffix !== '/kijani-labs/edit' &&
            suffix !== '/kijani-labs/wallets' &&
            suffix !== '/kijani-labs/dispute',
        ),
        '/unknown/deep/path',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          cy.request({
            method,
            url: `/${locale}${entityRoot}${suffix}`,
            failOnStatusCode: false,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(404);
            if (method === 'GET') {
              const doc = new DOMParser().parseFromString(
                response.body,
                'text/html',
              );
              expect(
                doc
                  .querySelector('meta[name="robots"]')
                  ?.getAttribute('content'),
              ).to.contain('noindex');
              expect(
                doc.querySelector('[data-system-page="not-found"]'),
              ).not.to.equal(null);
            }
          });
        }
      }
    });
  }
  it('renders the shared site not-found page for an unbuilt entity page', () => {
    cy.visit(`/en${entityRoot}/kijani-labs/claim`, { failOnStatusCode: false });
    cy.get('[data-system-page="not-found"]').should('be.visible');
    cy.get('main h1')
      .should('have.length', 1)
      .and('contain.text', 'Page not found');
    cy.get('main').should('not.contain.text', 'Page to build later');
  });
});

describe('entity owner routes (#511)', () => {
  for (const tab of ['edit', 'wallets']) {
    it(`${tab}: signed out sees the profile and band, never a form`, () => {
      cy.visit(`/en${entityRoot}/kijani-labs/${tab}`);
      cy.get('main h1').should('have.text', 'Kijani Labs');
      cy.contains('h2', 'Is this you?').should('be.visible');
      cy.get('nav[aria-label="Entity sections"] a').should('have.length', 2);
      cy.get('main form').should('not.exist');
      cy.get('head meta[name="robots"]')
        .should('have.attr', 'content')
        .and('contain', 'noindex');
    });
  }
});

const ownClaim = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  state: 'approved',
  email: 'private@example.test',
  submittedAt: '2026-12-01T00:00:00+00:00',
  reviewStartedAt: '2026-12-02T00:00:00+00:00',
  decidedAt: '2026-12-03T00:00:00+00:00',
  reason: 'The address could not be confirmed. <script>not executable</script>',
};
describe('entity ownership band (#511)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: claimant states, owner tabs, failed recheck and retry`, () => {
        cy.viewport(width, 900);
        stubAccountReads();
        cy.intercept('GET', '**/auth/oauth/providers*', []);
        stubDRepSession();
        let answer: object = {
          state: 'manager',
          claimPending: false,
          claim: ownClaim,
        };
        let failed = false;
        cy.intercept('GET', '**/entities/kijani-labs/me', (req) =>
          req.reply(
            failed
              ? { statusCode: 503, body: {} }
              : { statusCode: 200, body: answer },
          ),
        ).as('me');
        // The manager's Edit details form reads its details (#515).
        cy.intercept('GET', '**/entities/kijani-labs/details', {
          published: [],
          changes: [],
        });
        cy.visit(`/en${entityRoot}/kijani-labs/edit`, {
          onBeforeLoad(win) {
            setThemePreference(win, theme);
          },
        });
        cy.contains('h2', 'Your claim was approved').should('be.visible');
        cy.get('nav[aria-label="Entity sections"] a').should('have.length', 4);
        cy.contains('a', 'Link a wallet').should('be.visible');
        cy.injectAxe();
        cy.checkA11y('main', wcagAaScan);
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`entity-ownership-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.then(() => {
          failed = true;
        });
        cy.reload();
        cy.contains('h2', 'Could not check who manages this profile').should(
          'be.visible',
        );
        cy.get('nav[aria-label="Entity sections"] a').should('have.length', 2);
        cy.get('main form').should('not.exist');
        cy.then(() => {
          failed = false;
          answer = { state: 'managed_by_another', claimPending: false };
        });
        cy.contains('button', 'Try again').focus().should('have.focus');
        cy.contains('button', 'Try again').click();
        cy.get('main').should('contain.text', 'You do not manage this profile');
        cy.contains('h2', 'You do not manage this profile').should(
          'be.visible',
        );
        for (const state of ['submitted', 'in_review', 'declined']) {
          cy.then(() => {
            answer = {
              state: 'claim',
              claimPending: false,
              claim: { ...ownClaim, state },
            };
          });
          cy.reload();
          const heading = {
            submitted: 'Your claim was sent',
            in_review: 'Your claim is being checked',
            declined: 'Your claim was declined',
          }[state as 'submitted' | 'in_review' | 'declined'];
          cy.contains('h2', heading).should('be.visible');
          cy.get('nav[aria-label="Entity sections"] a').should(
            'have.length',
            2,
          );
          cy.get('main form').should('not.exist');
          if (state === 'declined') {
            cy.contains('main p', ownClaim.reason).should('be.visible');
            cy.get('main script').should('not.exist');
          }
        }
      });
    }
});
