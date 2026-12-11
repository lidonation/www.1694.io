import 'cypress-axe';
export {};
const fixture = () => Cypress.expose('pulseFixtureUrl') as string;
const control = (state: object) => cy.request('POST', fixture(), state);
const open = (query = '', theme = 'light') => {
  cy.visit('/en/cardano-governance-pulse' + query, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
      win.addEventListener('error', (event) => {
        void fetch(fixture(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            browserError: {
              message: event.message,
              file: event.filename,
              line: event.lineno,
              stack: event.error?.stack,
            },
          }),
        });
      });
    },
  });
  cy.get('[data-pulse-hydrated=true]').should('exist');
};
describe('Pulse filters', () => {
  beforeEach(() => {
    control({ reset: true });
    cy.viewport(1280, 900);
  });
  it('selects by keyboard, removes the anchor, reopens the same filters and scopes both feed routes', () => {
    open();
    cy.get('[data-filter-focus=type]').click();
    cy.contains('[role=option]', 'Information action').click();
    cy.location('search')
      .should('contain', 'type=info_action')
      .and('not.contain', 'at=');
    cy.get('[data-pulse-filters] button')
      .contains('Delegations')
      .should('have.attr', 'aria-disabled', 'true')
      .and('have.attr', 'aria-pressed', 'false');
    cy.get('[data-filter-focus=identity]').type('constitution');
    cy.get('[role=option]')
      .contains('Improve the constitution')
      .should('be.visible');
    cy.get('[data-filter-focus=identity]').type('{downarrow}{enter}');
    cy.location('search').should('contain', 'action=action1');
    cy.reload();
    cy.get('[data-filter-focus=type]').should('contain', 'Information action');
    cy.get('button[aria-label*="Improve the constitution"]').should('exist');
    cy.wait(16000);
    cy.request(fixture()).then(({ body }) => {
      const reads = body.requests.filter(
        (r: { path: string }) =>
          r.path.endsWith('/misc/activity') ||
          r.path.endsWith('/misc/activity/head'),
      );
      expect(
        reads.some(
          (r: { path: string; query: Record<string, string> }) =>
            r.path.endsWith('/head') &&
            r.query.type === 'info_action' &&
            r.query.action === 'action1' &&
            r.query.category === 'va',
        ),
      ).to.eq(true);
    });
  });
  it('keeps the selected activity kinds when adding a DRep and after reload', () => {
    open('?category=n');
    cy.get('[data-filter-focus=identity]').type('alice');
    cy.contains('[role=option]', 'Ada Lovelace').click();
    cy.location('search')
      .should('contain', 'category=n')
      .and('contain', 'drep=drep1alice');
    cy.get('[data-filter-focus=category-n]').should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.get('[data-filter-focus=category-va]').should(
      'have.attr',
      'aria-pressed',
      'false',
    );
    cy.reload();
    cy.get('[data-pulse-hydrated=true]').should('exist');
    cy.get('[data-filter-focus=category-n]').should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.get('[data-filter-focus=category-va]').should(
      'have.attr',
      'aria-pressed',
      'false',
    );
  });
  it('leaves unmatched input alone; empty results keep filters and clear recovers focus', () => {
    open('?type=info_action&action=emptyaction');
    cy.contains('No activity matches these filters').should('be.visible');
    cy.get('[data-filter-focus=identity]').type('zzzznomatch');
    cy.contains('No matches. The filters have not changed.').should(
      'be.visible',
    );
    cy.location('search').should('contain', 'action=emptyaction');
    cy.contains('button', 'Clear all filters').first().click();
    cy.location('search')
      .should('not.contain', 'action=')
      .and('not.contain', 'type=')
      .and('not.contain', 'category=');
    cy.get('[data-pulse-filters] button')
      .contains('Votes')
      .should('be.focused');
    cy.get('[data-entry-id="note:0"]').should('exist');
  });
  it('ignores unknown URL values without narrowing the feed', () => {
    open('?category=bogus&type=bogus&drep=unknown&action=missing');
    cy.get('[data-entry-id="note:0"]').should('exist');
    cy.get('[data-pulse-filters] button')
      .contains('Delegations')
      .should('have.attr', 'aria-pressed', 'true');
  });
  for (const width of [375, 768, 1280])
    for (const theme of ['light', 'dark'])
      it(`filtered controls at ${width}px in ${theme}: closed disclosure, truncation and axe`, () => {
        cy.viewport(width, 900);
        open('?type=info_action&drep=drep1alice', theme);
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.document().then((doc) => {
          doc.documentElement.style.setProperty('scroll-behavior', 'auto');
        });
        if (width === 375) {
          cy.contains('button', 'More filters (2 on)').should(
            'have.attr',
            'aria-expanded',
            'false',
          );
          cy.get('[data-filter-focus=identity]').should('not.exist');
          cy.contains('button', 'More filters (2 on)').click();
        }
        cy.get('[data-filter-focus=identity]').should('be.visible');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('.pulse-selection button').then((el) => {
          expect(el[0].getBoundingClientRect().width).to.be.at.most(width - 32);
        });
        cy.injectAxe();
        cy.checkA11y('[data-pulse-filters]');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.screenshot(`pulse-filters-${width}-${theme}`, {
          capture: 'viewport',
        });
      });
});
