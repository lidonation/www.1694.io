import 'cypress-axe';

const panel = '[data-network-details]';

function visit(query: string, locale = 'en') {
  cy.visit(`/${locale}/cardano-treasury-funded-entities?${query}`);
  cy.get('[data-entity-hydrated=true]').should('exist');
}
const noSidewaysScroll = (width: number) =>
  cy
    .document()
    .then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(width),
    );

describe('Entity network details and filters (#920)', () => {
  beforeEach(() => {
    const api = Cypress.expose('backendUrl');
    cy.request('POST', `${api}/__entities`, {
      count: 5,
      stale: false,
      failed: false,
    });
    cy.intercept('GET', `${api}/entities/**`, (request) => request.continue());
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
  });

  it('opens the details by keyboard, and Escape returns the focus', () => {
    cy.viewport(1280, 900);
    visit('view=network&show=list');
    cy.get('[data-network-row] button:contains("Network sample")')
      .first()
      .focus()
      .invoke('text')
      .then((name) => {
        cy.press(Cypress.Keyboard.Keys.SPACE);
        cy.get(panel)
          .should('be.visible')
          .and('contain.text', 'Sample award 0');
        cy.location('search').should('match', /&node=entity%3Anetwork-\d+$/);
        cy.focused().should('have.text', name).and('match', 'h2');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get(panel).should('not.exist');
        cy.focused().should('have.text', name).and('match', 'button');
      });
    cy.location('search').should('equal', '?view=network&show=list');
  });

  it('a press in the picture opens the nearest node beside it', () => {
    cy.viewport(1280, 900);
    visit('view=network');
    cy.get('[data-node="funder:amaru"] text').click();
    cy.get(panel).should('contain.text', 'Amaru');
    cy.get('[data-selected]').should('exist');
    cy.get('[data-node][data-faded]').should('exist');
    cy.get('[data-network-picture]').then(($picture) => {
      const right = $picture[0].getBoundingClientRect().right;
      cy.get(panel).should(($panel) =>
        expect($panel[0].getBoundingClientRect().left).to.be.at.least(right),
      );
    });
    cy.screenshot('network-details-1280', { capture: 'viewport' });
    cy.go('back');
    cy.get(panel).should('not.exist');
  });

  it('a shared address opens the same node, filters, currency and year', () => {
    cy.viewport(1280, 900);
    visit(
      'view=network&currency=USDM&node=entity:network-5&source=amaru&people=off&until=2025&undated=off',
    );
    cy.get(panel).should('contain.text', 'Network sample 5');
    cy.get(panel).find(':focus').should('not.exist');
    for (const value of ['Amaru', 'Up to 2025'])
      cy.contains('[role="combobox"]', value).should('be.visible');
    cy.contains('[aria-pressed="true"]', 'USDM').should('be.visible');
    cy.contains('label', 'Show people')
      .find('[role="switch"]')
      .should('have.attr', 'aria-checked', 'false');
    cy.get('[data-node^="person:"]').should('not.exist');
    cy.get('[role="status"]').should('contain.text', ' of 375 nodes showing');
    cy.screenshot('network-shared-1280', { capture: 'viewport' });
  });

  it('a node that does not exist leaves the address, and the notice stays', () => {
    cy.viewport(1280, 900);
    visit('view=network&node=entity:gone&until=2026');
    cy.get('[data-network-picture]').should('be.visible');
    cy.location('search').should('equal', '?view=network&until=2026');
    cy.contains('These address settings were not recognised: node.').should(
      'be.visible',
    );
  });

  it('closing details that an address opened leaves the focus in the network', () => {
    cy.viewport(1280, 900);
    visit('view=network&node=entity:network-5');
    cy.get('[data-network-picture]').should('be.visible');
    cy.get(panel).find('button:has(.lucide-x)').focus();
    cy.focused().should('match', `${panel} button`);
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.get(panel).should('not.exist');
    cy.focused().closest('[data-entity-network]').should('exist');
  });

  it('a search moves the picture to what it found', () => {
    cy.viewport(1280, 900);
    visit('view=network');
    cy.get('[data-network-picture]').should('be.visible');
    cy.get('input[type="search"]').type('invented person 42');
    cy.get('[data-layer]')
      .invoke('attr', 'transform')
      .should('contain', 'scale(2)');
    cy.contains('button', /^Invented Person 42$/).click();
    cy.get(panel).should('contain.text', 'Correct or remove this record');
    cy.screenshot('network-search-1280', { capture: 'viewport' });
  });

  for (const locale of ['en', 'de', 'ja'])
    it(`${locale}: on a phone the details are a sheet that leaves the picture in view`, () => {
      cy.viewport(375, 812);
      visit('view=network&show=picture&node=entity:network-1', locale);
      cy.get('[data-network-picture]').scrollIntoView();
      cy.get(panel).should(($sheet) => {
        const { top, bottom } = $sheet[0].getBoundingClientRect();
        expect(top).to.be.at.least(812 * 0.4);
        expect(Math.round(bottom)).to.equal(812);
      });
      noSidewaysScroll(375);
      cy.screenshot(`network-sheet-375-${locale}`, { capture: 'viewport' });
      cy.get(panel).find('button:has(.lucide-x)').click();
      cy.get(panel).should('not.exist');
    });

  for (const [width, height] of [
    [1280, 900],
    [375, 812],
  ])
    it(`the filters and the details have no accessibility violations at ${width}px`, () => {
      cy.viewport(width, height);
      visit('view=network&show=list&node=person:invented-0&until=2025');
      cy.get(panel).should('be.visible');
      cy.injectAxe();
      cy.checkA11y('main', {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      });
      cy.screenshot(`network-list-${width}`, { capture: 'viewport' });
      noSidewaysScroll(width);
    });
});
