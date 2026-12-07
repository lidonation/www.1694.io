import 'cypress-axe';
import { setThemePreference } from '../support/accountFixtures';

const root = '/cardano-treasury-funded-entities';
const profile = `/en${root}/alphagrowth`;

// These are a public smoke check, not the 5/512-row acceptance fixture.
for (const locale of ['de', 'ja']) {
  for (const width of [375, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${locale}: directory reflow and text contrast at ${width}px (${theme})`, () => {
        cy.viewport(width, 900);
        cy.visit(`/${locale}${root}`, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('html').should('have.attr', 'lang', locale);
        cy.get('main h1').not('.sr-only').should('be.visible');
        cy.get('[data-entity-grid] [data-entity-card]').should('be.visible');
        cy.document().should((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        });
        cy.injectAxe();
        cy.checkA11y('main', {
          runOnly: { type: 'rule', values: ['color-contrast'] },
        });
      });
    }
  }
}

for (const tab of ['edit', 'wallets']) {
  it(`signed out: ${tab} shows the public profile, not a management form`, () => {
    cy.visit(`${profile}/${tab}`);
    cy.get('main h1').should('contain.text', 'AlphaGrowth');
    cy.get('nav[aria-label="Entity sections"] a').should('have.length', 2);
    cy.get('main form').should('not.exist');
  });
}

it('signed out: claiming is unavailable on the sampled profile', () => {
  cy.request({ url: `${profile}/claim`, failOnStatusCode: false })
    .its('status')
    .should('equal', 404);
});

it('signed out: the reviewer counts and rendered reviewer UI are unavailable', () => {
  cy.request({
    url: `${Cypress.expose('backendUrl')}/entity-review/queues`,
    failOnStatusCode: false,
  })
    .its('status')
    .should('equal', 404);
  cy.visit('/en/review', { failOnStatusCode: false });
  cy.get('[data-system-page="not-found"]').should('be.visible');
});
