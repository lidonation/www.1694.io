import 'cypress-axe';
const root = '[data-votes-hydrated=true]:visible';
const route = () => `/en/dreps/${Cypress.expose('votesId')}/votes`;
const scenario = (state: string) =>
  cy.request(`${Cypress.expose('votesApi')}/__votes-recovery?state=${state}`);
beforeEach(() => scenario('ready'));
afterEach(() => scenario('ready'));
it('no matches clears filters/page and keeps select focus; page-end preserves filters', () => {
  scenario('matches');
  cy.visit(route() + '?vote=yes&status=expired');
  cy.contains('h3', 'No actions match these filters').should('be.visible');
  cy.contains('button', 'Clear filters').click();
  cy.location('search').should('eq', '?page=1');
  cy.get(root).find('[role=combobox]').first().should('be.focused');
  scenario('pageEnd');
  cy.visit(route() + '?vote=yes&page=99');
  cy.contains('button', 'Go to the first page').click();
  cy.location('search').should('eq', '?vote=yes&page=1');
});
it('initial failed server read recovers in-tab, removes retry and restores focus', () => {
  scenario('failed');
  cy.visit(route());
  cy.contains('h3', 'Could not load governance actions').should('be.visible');
  cy.get(root).find('article').should('not.exist');
  scenario('ready');
  cy.contains('button', 'Try again').focus().click();
  cy.get(root).find('article').should('have.length', 5);
  cy.get(root).find('[data-votes-heading]').should('be.focused');
});
it('stale refresh retains exact provenance/cards and deduplicates checking without moving select focus', () => {
  scenario('stale');
  cy.visit(route());
  cy.contains('This voting record may be out of date').should('be.visible');
  cy.intercept('**/gov-actions-votes?*', {
    delay: 350,
    statusCode: 503,
    body: {},
  }).as('refresh');
  cy.contains('button', 'Check again').click();
  cy.contains('button', 'Checking…').should('be.disabled');
  cy.get(root).find('[role=combobox]').first().focus();
  cy.get(root).find('article').should('have.length', 5);
  cy.wait('@refresh');
  cy.contains('Could not refresh the voting record').should('be.visible');
  cy.get(root).find('[role=combobox]').first().should('be.focused');
  cy.get(root)
    .find('time')
    .then(($times) => {
      const retained = Array.from($times).filter(
        (time) =>
          Date.parse(time.getAttribute('datetime')!) ===
          Date.parse('2020-01-01T00:00:00Z'),
      );
      expect(retained).to.have.length.at.least(2);
    });
  cy.get(root).scrollIntoView();
  cy.screenshot('votes-refresh-failed', { capture: 'viewport' });
});
it('confirmed absence clears target/fragment/filters and restores Vote focus', () => {
  scenario('actionMissing');
  cy.visit(route() + `?action=${Cypress.expose('votesAction')}&vote=yes#old`);
  cy.contains('h3', 'Action unavailable').should('be.visible');
  scenario('ready');
  cy.contains('button', 'Show the voting record').click();
  cy.location('search').should('eq', '?page=1');
  cy.location('hash').should('eq', '');
  cy.get(root).find('[role=combobox]').first().should('be.focused');
});
it('failed lookup retains target on retry, distinct from confirmed absence', () => {
  scenario('lookupFailed');
  const action = Cypress.expose('votesAction');
  cy.visit(route() + `?action=${action}`);
  cy.contains('h3', 'Could not find the linked action').should('be.visible');
  cy.contains('button', 'Try again').click();
  cy.location('search').should('eq', `?action=${action}`);
  cy.contains('h3', 'Action unavailable').should('not.exist');
});
it('local rationale retry preserves cards/selection and restores sensible focus with safe file link', () => {
  scenario('rationaleFailed');
  cy.visit(route() + '?page=2');
  cy.get(root).find('article').first().as('card');
  cy.get('@card').contains('button', 'Try again').should('be.visible');
  cy.get('@card')
    .contains('a', 'Open the rationale file')
    .should('have.attr', 'href', 'https://example.org/rationale.json');
  scenario('ready');
  cy.get('@card').contains('button', 'Try again').focus().click();
  cy.get('@card').contains('Published vote reason').should('be.visible');
  cy.location('search').should('eq', '?page=2');
  cy.get(root).find('article').should('have.length', 5);
  cy.focused().should('contain.text', 'Rationale');
});
it('partial/null/zero/unknown states retain cards and fit both themes at 320px', () => {
  cy.viewport(320, 812);
  for (const theme of ['light', 'dark'])
    for (const state of [
      'empty',
      'reference',
      'tally',
      'summary',
      'zero',
      'unknown',
      'rationaleMissing',
    ]) {
      scenario(state);
      cy.visit(route(), {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get(root).should('be.visible');
      if (state !== 'empty')
        cy.get(root).find('article').should('have.length', 5);
      if (state === 'summary' || state === 'zero')
        cy.get(root).find('[data-record-bar]').should('not.exist');
      if (state === 'unknown')
        cy.get(root)
          .find('article')
          .first()
          .should('contain.text', 'No vote recorded')
          .and('contain.text', 'Status unknown');
      cy.screenshot(`votes-recovery-${state}-${theme}-320`, {
        capture: 'viewport',
      });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        ),
      );
    }
});
it('tally retry is isolated to its proposal and preserves record URL and focus', () => {
  scenario('tally');
  cy.visit(route() + '?page=2&vote=yes');
  cy.intercept('**/gov-actions-votes?*').as('recordReload');
  cy.get(root).find('article').first().as('tallyCard');
  cy.get('@tallyCard').contains('button', 'Try tally again').focus().click();
  cy.get('@tallyCard').should('contain.text', '60.0% Yes');
  cy.get('@recordReload.all').should('have.length', 0);
  cy.get(root).find('article').should('have.length', 5);
  cy.location('search').should('eq', '?page=2&vote=yes');
  cy.focused().should('contain.text', 'Tally');
});
