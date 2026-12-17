import { setThemePreference } from '../support/accountFixtures';
const publicProfilePath =
  '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';

describe('Public profile (#305)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/analytics/dreps/*/voting-power*', {
      statusCode: 503,
      body: {},
    });
    cy.intercept('GET', '**/dreps/*/rationale-rate', {
      snapshotEpoch: 612,
      verified: 31,
      votes: 41,
    });
    cy.intercept('GET', '**/dreps/*/governance-participation', {
      participation: 41,
      total_actions: 46,
      non_participation: 5,
      rate: 89.1304347826,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 500 },
    });
  });
  for (const width of [320, 375, 768, 1024, 1280, 1536])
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
        cy.contains('h3', 'Scorecard')
          .parent()
          .within(() => {
            cy.contains(
              'Voted on 41 of 46 governance actions since registration',
            ).should('be.visible');
            cy.contains('Published a rationale with 31 of 41 votes').should(
              'be.visible',
            );
            cy.contains('Through the end of epoch 612').should('be.visible');
            cy.contains('a', 'See all votes')
              .should('have.attr', 'href')
              .and('match', /\/votes$/);
          });
        cy.get('main [data-profile-kind]').should('be.visible');
        cy.get('main progress').should(($bar) => {
          const progress = $bar[0] as HTMLProgressElement;
          expect(progress.value).to.eq(41);
          expect(progress.max).to.eq(46);
          expect(progress.getBoundingClientRect().height).to.eq(8);
        });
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
          cy.contains('dt', 'Total passed')
            .next('dd')
            .should('contain.text', '4 withdrawals')
            .find('[role="img"]')
            .invoke('attr', 'aria-label')
            .should('eq', '₳\u00a010.00');
        });
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`public-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
    }
  it('opens the treasury explanation and closes with Escape, returning focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.get(
      'main button[aria-label="About Treasury withdrawals that passed"]',
    ).click();
    cy.get('[role="dialog"]')
      .filter(':visible')
      .should('contain', 'Each amount is the sum');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role="dialog"]').should('not.exist');
    cy.get(
      'main button[aria-label="About Treasury withdrawals that passed"]',
    ).should('have.focus');
  });
  it('exposes definitions on keyboard focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('main button[aria-label="About Voting power"]')
      .scrollIntoView()
      .focus();
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should('contain', 'last epoch boundary');
    cy.get('main button[aria-label="About Live stake"]')
      .scrollIntoView()
      .focus();
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should(
        'contain',
        'delegated to the DRep at the last successful refresh',
      );
  });
});
