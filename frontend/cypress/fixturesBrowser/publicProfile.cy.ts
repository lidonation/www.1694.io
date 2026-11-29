import { setThemePreference } from '../support/accountFixtures';
const publicProfilePath =
  '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';

describe('Public profile (#305)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/*/governance-participation', {
      participation: 41,
      total_actions: 46,
      non_participation: 5,
      rate: 89.1304347826,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 500 },
    });
  });
  for (const width of [375, 768, 1280])
    for (const theme of ['light', 'dark']) {
      it(`keeps content and controls readable at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(publicProfilePath, {
          onBeforeLoad(win) {
            setThemePreference(win, theme);
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.contains('41 of 46 actions').should('be.visible');
        cy.get('main [data-profile-kind]').should('be.visible');
        cy.contains('Published biography visible without JavaScript.').should(
          'be.visible',
        );
        cy.get('main h1')
          .should('have.length', 1)
          .and('have.text', 'Ada Lovelace');
        cy.get('main').within(() => {
          cy.contains('button', 'Delegate').should('be.visible');
          cy.contains('3.12% of total').should('be.visible');
          cy.contains('↑ +0.42%').should('be.visible');
          cy.contains('₳ 10 · 4 withdrawals').should('be.visible');
        });
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`public-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
    }
  it('opens the treasury explanation with Enter and closes with Escape, returning focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.get('button[aria-label="About Treasury withdrawals that passed"]')
      .scrollIntoView()
      .focus();
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.get('[role="dialog"]')
      .should('be.visible')
      .and(
        'contain',
        'Each amount is the sum of the treasury withdrawals that were enacted',
      );
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role="dialog"]').should('not.exist');
    cy.get(
      'button[aria-label="About Treasury withdrawals that passed"]',
    ).should('have.focus');
  });
  it('exposes definitions on keyboard focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('button[aria-label="About Voting power"]').scrollIntoView().focus();
    cy.contains('[role="tooltip"]', 'last epoch boundary').should('be.visible');
    cy.get('button[aria-label="About Live stake"]').scrollIntoView().focus();
    cy.contains('[role="tooltip"]', 'delegated to the DRep now').should(
      'be.visible',
    );
  });
});
