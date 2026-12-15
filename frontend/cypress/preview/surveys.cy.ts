import { setThemePreference } from '../support/accountFixtures';

const root = '/en/cardano-governance-surveys';
const publicSurvey =
  'b9de964bc4e75518d71ef9b2a21410f2f96bc9e86e5ef9aecf76dcca09119c86/0';
const customSurvey =
  '117dd6f740e26be1db5b3c7bcc94e2da4bf54bc23c9c24d88f4a73c48f4f1944/0';
const cancelledSurvey =
  'e19c99eac900bc2d7c8ceadbdd20eab8afbcbcf3c11b4c04cb7d419360f56c1a/0';

for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`renders the Preview survey at ${width}px in ${theme} without page overflow`, () => {
      cy.viewport(width, 900);
      cy.visit(`${root}/${publicSurvey}`, {
        onBeforeLoad: (win) => setThemePreference(win, theme),
      });
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.contains('main h1', 'Survey for Stakeholder + Keyholder').should(
        'be.visible',
      );
      cy.contains('[role="tab"]', 'Questions').should('be.visible');
      cy.contains('[role="tab"]', 'Definition').click();
      cy.contains('[role="tab"]', 'Definition').should(
        'have.attr',
        'aria-selected',
        'true',
      );
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(width);
      });
    });
  }
}

it('renders a public custom-question survey and preserves the cancelled tally', () => {
  cy.visit(`${root}/${customSurvey}`);
  cy.contains('main h1', 'Cardano Developer Survey 2026').should('be.visible');
  cy.visit(`${root}/${cancelledSurvey}`);
  cy.contains('main', 'Cancelled').should('be.visible');
  cy.request(`${Cypress.expose('backendUrl')}/surveys/${cancelledSurvey}/tally`)
    .its('body.data.answers_counted')
    .should('equal', 0);
});

it('requires sign-in to create a survey', () => {
  cy.visit(`${root}/new`);
  cy.contains('main h1', 'Create a survey').should('be.visible');
  cy.contains('main', 'Sign in with a survey role to create a survey.').should(
    'be.visible',
  );
});

it('requires sign-in to check an anchor', () => {
  cy.visit(`${root}/link`);
  cy.contains('main h1', 'Link a survey to a governance action').should(
    'be.visible',
  );
  cy.contains('main', 'Sign in to get a link kit or check an anchor.').should(
    'be.visible',
  );
});
