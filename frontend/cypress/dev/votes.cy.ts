import 'cypress-axe';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import ja from '../../messages/ja.json';
import sw from '../../messages/sw.json';
import zh from '../../messages/zh.json';
import vi from '../../messages/vi.json';
const catalogs = { en, de, ja, sw, zh, vi };
const id = () => Cypress.expose('votesId') as string;
const active = '[data-votes-hydrated=true]:visible';
// The profile content fades in from 65% opacity; axe must read settled colours.
function motion(value: string) {
  cy.wrap(
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-reduced-motion', value }] },
    }),
  );
}
beforeEach(() => motion('reduce'));
afterEach(() => motion('no-preference'));
const route = (locale = 'en') => `/${locale}/dreps/${id()}/votes`;
const open = (url: string, theme = 'light') =>
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
function fit() {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    ),
  );
}
for (const [locale, messages] of Object.entries(catalogs)) {
  for (const theme of ['light', 'dark']) {
    it(`${locale} ${theme}: 375px wraps controls with padding; shared lists remain usable`, () => {
      cy.viewport(375, 812);
      open(route(locale) + '?vote=did_not_vote', theme);
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.get(active)
        .find('[data-votes-filters] [role=combobox]')
        .should('have.length', 3)
        .each(($button) => {
          const style = getComputedStyle($button[0]);
          expect(parseFloat(style.paddingTop)).to.be.at.least(8);
          expect(parseFloat(style.paddingBottom)).to.be.at.least(8);
          expect($button[0].getBoundingClientRect().height).to.be.at.least(40);
        });
      cy.get(active)
        .find('[data-votes-filters] [role=combobox]')
        .first()
        .should('contain.text', messages.votesTab.did_not_vote);
      cy.get(active)
        .find('[data-voting-record]')
        .then(($summary) =>
          cy
            .get(active)
            .find('[data-votes-filters]')
            .then(($filters) =>
              expect($summary[0].getBoundingClientRect().top).to.be.lessThan(
                $filters[0].getBoundingClientRect().top,
              ),
            ),
        );
      cy.contains('a', messages.ui.next).should('be.visible');
      cy.get(active)
        .find('[data-votes-results] [data-muted]')
        .should('have.length.at.least', 1);
      cy.injectAxe();
      cy.checkA11y('[data-votes-results]', {
        runOnly: { type: 'rule', values: ['color-contrast'] },
      });
      fit();
      cy.get(active).find('[data-votes-filters]').scrollIntoView();
      cy.screenshot(`votes-${locale}-${theme}-375`, { capture: 'viewport' });
      open(`/${locale}/dreps/list`, theme);
      cy.get('[role=combobox]').should('have.length.at.least', 1);
      fit();
      open(`/${locale}/dreps/${id()}/delegators`, theme);
      cy.get('[role=combobox]').should('have.length.at.least', 1);
      fit();
    });
  }
}
it('target landing opens atomic page and rationale, clears filters; filter/pager and Back restore journey', () => {
  cy.viewport(1280, 900);
  const action = Cypress.expose('votesAction') as string;
  open(
    route() +
      `?action=${action}&vote=no&status=expired&page=99#action-${action}`,
  );
  cy.get(active)
    .find(`#action-${action}`)
    .should('be.focused')
    .and('contain.text', 'Show less')
    .and('have.css', 'outline-width', '2px');
  cy.location('search').should('eq', `?action=${action}&page=2`);
  cy.intercept('**/gov-actions-votes/locate*').as('locateAgain');
  cy.get(active).find('[role=combobox]').first().focus().click();
  cy.contains('[role=option]', 'No').click();
  cy.location('search').should('eq', '?vote=no&page=1');
  cy.location('hash').should('eq', '');
  cy.go('back');
  cy.wait('@locateAgain');
  cy.get(active).find(`#action-${action}`).should('be.focused');
  cy.contains('a', 'Next').click();
  cy.location('search').should('eq', '?page=3');
  cy.location('hash').should('eq', '');
  cy.go('back');
  cy.get(active).find(`#action-${action}`).should('be.focused');
  cy.screenshot('votes-target-desktop', { capture: 'viewport' });
});
it('desktop filter and directory layout, full five rows and contrast in both themes', () => {
  cy.viewport(1280, 900);
  for (const theme of ['light', 'dark']) {
    open(route(), theme);
    cy.get('html').should('have.attr', 'data-theme', theme);
    cy.get(active)
      .find('[data-votes-results] article')
      .should('have.length', 5);
    cy.get(active)
      .find('[data-votes-filters] [role=combobox]')
      .then(($controls) => {
        const rects = Array.from($controls).map((e) =>
          e.getBoundingClientRect(),
        );
        expect(
          Math.max(...rects.map((r) => r.top)) -
            Math.min(...rects.map((r) => r.top)),
        ).to.be.lessThan(2);
      });
    cy.injectAxe();
    cy.checkA11y('[data-votes-results]', {
      runOnly: { type: 'rule', values: ['color-contrast'] },
    });
    fit();
    cy.screenshot(`votes-desktop-${theme}`, { capture: 'viewport' });
  }
  open('/en/dreps/list');
  cy.get('[data-directory-filters=row]').should('be.visible');
  fit();
});

for (const width of [320, 768, 1024])
  it(`long target content reflows at ${width}px in both themes`, () => {
    cy.viewport(width, 900);
    for (const theme of ['light', 'dark']) {
      open(route() + `?action=${Cypress.expose('votesAction')}`, theme);
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.get(active).find('article').should('have.length', 5);
      cy.get(active)
        .find('h3')
        .contains('A long published governance action title')
        .should('have.attr', 'translate', 'no');
      cy.get(active)
        .find('[data-votes-filters] [role=combobox]')
        .should('have.length', 3);
      fit();
    }
  });
