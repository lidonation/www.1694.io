import 'cypress-axe';

const hash = 'a'.repeat(64);
const path = `/en/cardano-governance-surveys/${hash}`;

describe('Public survey detail', () => {
  it('renders the survey and opens Definition from the keyboard', () => {
    cy.intercept('**/auth/governance/session', { statusCode: 401, body: {} });
    cy.viewport(375, 812);
    cy.visit(`${path}/0`);
    cy.contains('h1', 'Preview fixture').should('be.visible');
    cy.contains('h3', '1. Should we continue?').should('be.visible');
    cy.contains('button', 'Questions').focus().type('{end}');
    cy.get('[role="tab"][aria-selected="true"]').should(
      'contain.text',
      'Definition',
    );
    cy.contains('urn:cardano:poll-method:single-choice:v2').should(
      'be.visible',
    );
  });

  it('shows numbered content when the hash fails and no cached header on a 503', () => {
    cy.visit(`${path}/1`);
    cy.contains('does not match the hash recorded on chain').should(
      'be.visible',
    );
    cy.contains('em', 'Question 1').should('be.visible');
    cy.contains('em', 'Option 2').should('be.visible');
    cy.visit(`${path}/2`);
    cy.contains('h1', 'Survey unavailable').should('be.visible');
    cy.contains('Preview fixture').should('not.exist');
    cy.get('[role="tablist"]').should('not.exist');
  });

  it('ranks with keyboard buttons on mobile and keeps focus with the moved option', () => {
    cy.intercept('**/auth/governance/session', {
      role: 'stakeholder',
      credential: 'fixture-key',
      expiresAt: '2027-01-01',
    });
    cy.intercept('**/auth/governance/roles', []);
    cy.viewport(375, 812);
    cy.visit(`${path}/3`);
    function press(name: string) {
      cy.get(`button[aria-label="${name}"]`).focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
    }
    cy.contains('button', 'Answer this survey').click();
    press('Add First');
    cy.focused().should('have.attr', 'aria-label', 'Remove First');
    press('Add Second');
    press('Move up Second');
    cy.focused().should('have.attr', 'aria-label', 'Remove Second');
    cy.contains('[role="status"]', 'Second is ranked 1.');
    press('Move down Second');
    cy.contains('[role="status"]', 'Second is ranked 2.');
    press('Remove Second');
    cy.focused().should('have.attr', 'aria-label', 'Add Second');
    cy.contains('button', 'Review').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.focused().should('have.text', 'Your answers are ready for review');
    cy.get('[role="dialog"]').within(() => {
      cy.contains('h3', '1. Rank the options').should('be.visible');
      cy.contains('ol li', 'First').should('be.visible');
      cy.contains('fixture-key').should('be.visible');
    });
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role="dialog"]').should('not.be.visible');
    cy.focused().should('have.text', 'Review');
    cy.get('button[aria-label="Remove First"]').should('be.visible');
  });
});
