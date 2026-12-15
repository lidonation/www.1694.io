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
});
