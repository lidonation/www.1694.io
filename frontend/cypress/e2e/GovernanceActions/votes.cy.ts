import 'cypress-axe';
import fixture from '../../fixtures/governance-action-route.json';
import list from '../../fixtures/governance-action-list.json';
const base = '/en/cardano-governance-actions';
const path = `${base}/${fixture.record.id}/votes`;
const votes = () => cy.get('[data-action-votes]');
function visit(width: number, theme: string) {
  cy.viewport(width, 900);
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.document().then((doc) => doc.fonts.ready);
}
describe('Action votes page (#423)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('server renders public votes and crawlable pagination; unknown action is a 404', () => {
    cy.request(path).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.querySelector('h1')?.textContent).to.equal('Who voted');
      expect(doc.body.textContent).to.contain('Lovelace Fellowship');
      expect(doc.querySelector(`a[href="${path}?page=2"]`)).not.to.equal(null);
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.contain(`/en/cardano-governance-actions/${fixture.record.id}/votes`);
    });
    cy.request({
      url: `${base}/${fixture.unknownId}/votes`,
      failOnStatusCode: false,
    })
      .its('status')
      .should('equal', 404);
  });
  it('opens View all, switches pools, filters Yes and preserves the view after reload and back', () => {
    cy.viewport(1280, 900);
    cy.visit(`${base}/${fixture.record.id}`);
    cy.contains('a', 'View all 776 votes').click();
    votes().contains('[role="tab"]', 'Stake pools (563)').click();
    cy.location('search').should('equal', '?body=pools');
    votes().contains('[role="combobox"]', 'Vote: Any').click();
    cy.contains('[role="option"]', 'Yes').click();
    cy.location('search').should('equal', '?body=pools&vote=yes');
    cy.reload();
    votes().should('contain', '540 votes match');
    votes()
      .find('table:visible tbody tr')
      .should('have.length', 24)
      .each((row) => cy.wrap(row).should('contain', 'Yes'));
    votes().contains('a', 'Next').click();
    cy.location('search').should('contain', 'page=2');
    cy.go('back');
    cy.location('search').should('not.contain', 'page=2');
  });
  for (const width of [375, 1280])
    it(`${width}px: opens a DRep rationale with the keyboard and restores focus`, () => {
      cy.intercept('GET', '**/dreps/vote-rationale?*', {
        body: { body: { comment: 'A **public vote rationale**.' } },
      }).as('rationale');
      cy.intercept('GET', '**/translation-volunteers/metrics', {
        statusCode: 503,
      }).as('clientReady');
      visit(width, 'light');
      cy.wait('@clientReady');
      votes().contains('button:visible', 'Read rationale').as('trigger');
      cy.get('@trigger').focus().should('be.focused');
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('[role="dialog"]').should('be.visible');
      cy.wait('@rationale')
        .its('request.query')
        .should('deep.equal', {
          url: 'https://example.org/rationale.json',
          hash: 'ab'.repeat(32),
        });
      cy.get('[role="dialog"]')
        .should('be.visible')
        .within(() => {
          cy.contains('strong', 'public vote rationale').should('be.visible');
        });
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[role="dialog"]').should('not.exist');
      cy.get('@trigger').should('be.focused');
      cy.location('pathname').should('equal', path);
    });
  for (const width of [375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: correct table/cards, controls, no overflow and axe`, () => {
        visit(width, theme);
        cy.get('html').should('have.attr', 'data-theme', theme);
        votes()
          .find('table')
          .should(width >= 1024 ? 'be.visible' : 'not.be.visible');
        if (width < 1024)
          votes()
            .find('ul:visible')
            .first()
            .should('have.css', 'grid-template-columns')
            .then((columns) =>
              expect(String(columns).trim().split(/\s+/)).to.have.length(
                width >= 768 ? 2 : 1,
              ),
            );
        votes()
          .find('[role="tablist"]')
          .should(width >= 768 ? 'be.visible' : 'not.be.visible');
        votes()
          .find(width >= 1024 ? 'table:visible' : 'ul:visible')
          .contains('Changed from No in epoch 643')
          .should('be.visible');
        cy.injectAxe();
        cy.checkA11y('main', undefined, (violations) => {
          expect(
            violations.map(({ id, nodes }) => ({
              id,
              targets: nodes.map((node) => node.target),
            })),
            'axe violations',
          ).to.deep.equal([]);
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`action-votes-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
  it('search, clear and committee states', () => {
    visit(1280, 'light');
    votes().find('input[type="search"]').type('Lovelace{enter}');
    cy.location('search').should('contain', 'q=Lovelace');
    votes().should('contain', '1 result for “Lovelace”');
    votes().contains('button', 'Clear filters').click();
    votes().contains('[role="tab"]', 'Constitutional committee (6)').click();
    votes().find('table:visible th').should('have.length', 4);
    votes()
      .find('table:visible')
      .should('contain', 'Did not vote')
      .and('not.contain', 'Voting power');
  });
  for (const theme of ['light', 'dark'])
    for (const state of ['empty', 'no-match', 'failed'] as const)
      it(`${state} state in ${theme} is accessible`, () => {
        const query = state === 'failed' ? 'fixture-failed' : 'no-such-voter';
        const address =
          state === 'empty'
            ? `${base}/${list.data[1].id}/votes`
            : `${path}?q=${query}`;
        cy.visit(address, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        const headings = {
          empty: 'No votes have been cast yet',
          'no-match': 'No votes match',
          failed: 'We could not load the votes',
        };
        votes().should('contain', headings[state]);
        if (state === 'empty')
          votes().find('input,[role="tablist"]').should('not.exist');
        if (state === 'failed')
          votes().find('[data-action-source]').should('not.exist');
        cy.injectAxe();
        cy.checkA11y('main', undefined, (violations) => {
          expect(
            violations.map(({ id, nodes }) => ({
              id,
              targets: nodes.map((node) => node.target),
            })),
            'axe violations',
          ).to.deep.equal([]);
        });
      });
  for (const theme of ['light', 'dark'])
    it(`loading in ${theme} keeps controls usable`, () => {
      visit(1280, theme);
      cy.intercept(
        { method: 'GET', pathname: path, query: { vote: 'no' } },
        (request) => {
          request.on('response', (response) => {
            response.setDelay(1500);
          });
        },
      );
      votes().contains('[role="combobox"]', 'Vote: Any').click();
      cy.contains('[role="option"]', 'No').click();
      votes().contains('Loading votes…').should('be.visible');
      votes().find('input[type="search"]').should('be.enabled');
      votes()
        .find('[role="combobox"]:visible')
        .should('not.have.attr', 'aria-disabled', 'true');
      cy.injectAxe();
      cy.checkA11y('main');
      votes().should('contain', '8 votes match');
    });
});
