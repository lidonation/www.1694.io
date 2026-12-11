import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

// #536: translated MBOs & Groups copy fits the cards, selects and group page
// at 375 px. German and Japanese carry the longest labels; every option of both
// selects is chosen and its trigger, popup and option rows are measured.
const catalogs = { en, de, ja, sw, vi, zh };
type Locale = keyof typeof catalogs;
const cards = '[data-mbo-grid] > li';
const combobox = (index: number) => cy.get('main [role="combobox"]').eq(index);

const fixture = (enabled: boolean) =>
  cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
    enabled,
  });
// Cycle figures are read in the browser; their own specs cover the states.
const stubCycleReads = () => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${backend}/funding-groups/*/cycles/*`, {
    statusCode: 503,
    body: {},
  });
  cy.intercept('GET', `${backend}/funding-groups/*/cycles/*/summary`, {
    statusCode: 503,
    body: {},
  });
};

function fits(element: HTMLElement, what: string) {
  // Screen-reader-only text is clipped to 1 px on purpose.
  if (element.closest('.sr-only')) return;
  expect(element.scrollWidth, `${what} width`).to.be.at.most(
    element.clientWidth + 1,
  );
  expect(getComputedStyle(element).textOverflow, `${what} ellipsis`).not.to.eq(
    'ellipsis',
  );
}
const noPageOverflow = () =>
  cy
    .document()
    .then((doc) =>
      expect(doc.documentElement.scrollWidth, 'page width').to.be.at.most(
        doc.documentElement.clientWidth,
      ),
    );
const textFits = (selector: string) =>
  cy
    .get(selector)
    .find('h1, h2, h3, p, a, dt, dd, [data-slot="badge"]')
    .each(($element) =>
      fits($element[0], `${$element[0].tagName} “${$element.text()}”`),
    );

function chooseEveryOption(index: number, labels: string[]) {
  for (const label of labels) {
    combobox(index).click();
    cy.get('[role="listbox"]')
      .should('be.visible')
      .then(($list) => {
        const box = $list[0].getBoundingClientRect();
        expect(box.left, 'popup left').to.be.at.least(0);
        expect(box.right, 'popup right').to.be.at.most(375);
      });
    cy.get('[role="option"]').each(($option) => {
      fits($option[0], `option “${$option.text()}”`);
      expect($option[0].scrollHeight, 'option height').to.be.at.most(
        $option[0].clientHeight + 1,
      );
    });
    cy.contains('[role="option"]', label).click();
    combobox(index)
      .should('contain.text', label)
      .then(($trigger) => {
        fits($trigger[0], `trigger “${label}”`);
        const box = $trigger[0].getBoundingClientRect();
        expect(box.right, 'trigger right').to.be.at.most(375);
      });
  }
}

describe('MBOs & Groups in six languages at 375 px (#536)', () => {
  beforeEach(() => {
    cy.viewport(375, 812);
    fixture(true);
    stubCycleReads();
  });
  afterEach(() => fixture(false));

  for (const locale of ['de', 'ja'] as const) {
    const t = catalogs[locale];
    it(`${locale}: every Kind and Funding role option fits its select and the cards wrap`, () => {
      cy.visit(`/${locale}/cardano-mbos-groups`);
      cy.get(cards).should('have.length.at.least', 6);
      cy.get('main h1').should('be.visible');
      chooseEveryOption(0, [
        t.mboRoutes.kinds.mbo,
        t.mboRoutes.kinds.dao,
        t.mboRoutes.kinds.group,
        t.mboRoutes.allKinds,
      ]);
      chooseEveryOption(1, [
        t.mboRoutes.roles.recipient,
        t.mboRoutes.roles.administrator,
        t.mboRoutes.roles.both,
        t.mboRoutes.allRoles,
      ]);
      cy.get(cards).should('have.length.at.least', 6);
      textFits(cards);
      cy.get(cards).each(($card) =>
        expect($card.text()).to.contain(
          t.mboDirectory.fundingRole.split('{role}')[0].trim(),
        ),
      );
      noPageOverflow();
    });
  }

  for (const locale of Object.keys(catalogs) as Locale[]) {
    const t = catalogs[locale];
    it(`${locale}: the directory and the Intersect, Amaru and PRAGMA pages fit`, () => {
      cy.visit(`/${locale}/cardano-mbos-groups`);
      cy.get('html').should('have.attr', 'lang', locale);
      cy.get(cards).should('have.length.at.least', 6);
      textFits(cards);
      noPageOverflow();
      for (const slug of ['intersect', 'amaru', 'pragma']) {
        cy.visit(`/${locale}/cardano-mbos-groups/${slug}`);
        cy.get('main h1').should('be.visible');
        if (slug === 'intersect')
          cy.contains('main h2', t.mboProcess.title).should('be.visible');
        if (slug === 'pragma')
          cy.contains('main', t.mboProcess.noProcessTitle).should('be.visible');
        if (slug === 'amaru')
          cy.get('main').should(
            'contain.text',
            t.mboDirectory.projectOf.replace('{name}', 'PRAGMA'),
          );
        textFits('main');
        noPageOverflow();
      }
    });
  }
});
