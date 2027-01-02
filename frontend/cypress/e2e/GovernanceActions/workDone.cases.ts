import 'cypress-axe';
import { nativeEnter } from '../../support/nativeKeyboard';
import fixture from '../../fixtures/governance-action-work.json';

const path = `/en/cardano-governance-actions/${fixture.record.id}`;
const work = `${path}/work`;

/** The page applies the saved theme again once it is interactive. */
function visit(url: string, theme: string) {
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
}

describe('Work done on a funded action (#980)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/auth/governance/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
    cy.intercept(
      `${Cypress.expose('backendUrl')}/governance-actions/${fixture.record.id}/work`,
      fixture.work,
    ).as('work');
  });

  it('keeps the full text in the page, and gives Work done its own address and title', () => {
    for (const [url, title] of [
      [path, fixture.record.title],
      [work, `Work done · ${fixture.record.title}`],
    ])
      cy.request(url).then(({ body }) => {
        const doc = new DOMParser().parseFromString(body, 'text/html');
        expect(doc.title).to.contain(title);
        expect(
          doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
        ).to.match(new RegExp(`${url}$`));
        expect(doc.querySelectorAll('main h1')).to.have.length(1);
        expect(doc.querySelectorAll('main [role="tab"]')).to.have.length(2);
        expect(doc.querySelector('main')?.textContent).to.contain(
          fixture.record.anchor.abstract,
        );
      });
  });

  for (const width of [390, 1440])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: switches tabs, keeps the address, and opens a milestone by keyboard`, () => {
        cy.viewport(width, 1000);
        visit(path, theme);
        cy.get('[data-governance-action-detail]', { timeout: 15000 }).should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.contains('[role="tab"]', 'What it asks for').should(
          'have.attr',
          'aria-selected',
          'true',
        );
        cy.get('@work.all').should('have.length', 0);

        cy.contains('[role="tab"]', 'Work done').click();
        cy.location('pathname').should('equal', work);
        cy.contains('h2', 'Work in the code').should('be.visible');
        cy.go('back');
        cy.location('pathname').should('equal', path);
        cy.contains('h2', 'Work in the code').should('not.exist');

        visit(work, theme);
        cy.contains('[role="tab"]', 'Work done').should(
          'have.attr',
          'aria-selected',
          'true',
        );
        cy.contains('h2', 'Work in the code').should('be.visible');
        cy.contains('button', 'Milestone 4')
          .should('have.attr', 'aria-expanded', 'false')
          .focus();
        nativeEnter();
        cy.contains('button', 'Milestone 4').should(
          'have.attr',
          'aria-expanded',
          'true',
        );
        cy.contains('dt', 'Acceptance criteria').should('be.visible');
        cy.get('main button[aria-expanded="true"]')
          .filter(':contains("Milestone")')
          .should('have.length', 1);

        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.screenshot(`980-work-${width}-${theme}`, { capture: 'fullPage' });
        cy.injectAxe();
        cy.checkA11y('[data-governance-action-detail]');
      });
});
