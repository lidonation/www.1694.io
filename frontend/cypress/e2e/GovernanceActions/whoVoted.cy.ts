import 'cypress-axe';
import fixture from '../../fixtures/governance-action-route.json';
import list from '../../fixtures/governance-action-list.json';

const path = '/en/cardano-governance-actions';
const { record } = fixture;
const card = () => cy.contains('main section h2', 'Who voted').parent();
function visit(id: string, theme: string) {
  cy.visit(`${path}/${id}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.document().then((doc) => doc.fonts.ready);
  cy.get('html').should('have.attr', 'data-theme', theme);
}
function voters() {
  return card().find(
    '[role="tabpanel"]:visible table:visible tbody tr, [role="tabpanel"]:visible ul:visible > li',
  );
}

describe('Who voted card (#422)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('server-renders the latest DReps and View all for the default body', () => {
    cy.request(`${path}/${record.id}`).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.body.textContent).to.contain('Lovelace Fellowship');
      expect(
        doc.querySelector(`a[href="${path}/${record.id}/votes"]`)?.textContent,
      ).to.equal('View all 776 votes');
    });
  });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: switches bodies, links and passes axe with contrast`, () => {
        cy.viewport(width, 900);
        visit(record.id, theme);
        voters().should('have.length', 50);
        voters().first().should('contain', 'Ada');
        card()
          .contains('a', 'Lovelace Fellowship')
          .should('have.attr', 'href')
          .and('match', /^\/en\/dreps\/drep1/);
        card().contains('No name provided').closest('a').should('not.exist');
        cy.injectAxe();
        cy.checkA11y('main');
        if (width < 768) {
          card().find('[role="tablist"]').should('not.be.visible');
          card().find('[role="combobox"]').should('be.visible').click();
          cy.get('[role="option"]:visible')
            .contains('Constitutional committee (6)')
            .click();
        } else {
          card().find('[role="combobox"]').should('not.be.visible');
          card()
            .find('[role="tab"]')
            .first()
            .focus()
            .type('{rightarrow}{rightarrow}');
          card()
            .find('[role="tab"][aria-selected="true"]')
            .should('contain', 'Constitutional committee (6)');
        }
        voters().should('have.length', 6);
        voters().should('not.contain', 'Did not vote');
        card()
          .contains('a', 'View all 776 votes')
          .should(
            'have.attr',
            'href',
            `${path}/${record.id}/votes?body=committee`,
          );
        cy.checkA11y('main');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`who-voted-${width}-${theme}`, { capture: 'fullPage' });
      });
  it('says when no votes have been cast, with no tabs and no link', () => {
    visit(list.data[1].id, 'light');
    card().should('contain', 'No votes have been cast yet.');
    card().find('[role="tablist"], [role="combobox"], a').should('not.exist');
    cy.injectAxe();
    cy.checkA11y('main');
  });
});
