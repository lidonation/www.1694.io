import 'cypress-axe';
const root = '/en/cardano-treasury-funded-entities';
function fixture(count = 512, stale = false, failed = false) {
  cy.request('POST', `${Cypress.expose('backendUrl')}/__entities`, {
    count,
    stale,
    failed,
  });
}
function visit(path = root, theme = 'light') {
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('[data-entity-hydrated=true]').should('exist');
  cy.get('h1').should('contain.text', 'Cardano Entities');
}
function choose(label: string, value: string) {
  cy.get('[role="combobox"]:visible')
    .filter(
      (_, el) =>
        el
          .getAttribute('aria-labelledby')
          ?.split(' ')
          .some(
            (id) => el.ownerDocument.getElementById(id)?.textContent === label,
          ) ?? false,
    )
    .click();
  cy.get('[role="option"]:visible')
    .contains(new RegExp(`^${value}$`))
    .click();
}
describe('Entities directory (#503)', () => {
  beforeEach(() => {
    fixture();
    cy.intercept('GET', `${Cypress.expose('backendUrl')}/entities*`, (req) =>
      req.continue(),
    );
    cy.intercept(
      'GET',
      `${Cypress.expose('backendUrl')}/entities/network`,
      (req) => req.continue(),
    );
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('server renders a public directory with cards and canonical metadata', () => {
    cy.request(root).then(({ body, status }) => {
      expect(status).to.equal(200);
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.querySelectorAll('[data-entity-card]')).to.have.length(24);
      expect(doc.body.textContent).not.to.contain(
        'Being listed is not an endorsement',
      );
      expect(
        doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      ).to.equal('index, follow');
    });
  });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      for (const count of [5, 512])
        it(`${width}px ${theme}, ${count} entities: responsive cards and no horizontal overflow`, () => {
          fixture(count);
          cy.viewport(width, 1000);
          visit(root, theme);
          cy.get('[data-entity-card]').should(
            'have.length',
            Math.min(24, count),
          );
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get('[data-entity-grid]').should(($grid) => {
            expect(
              getComputedStyle($grid[0]).gridTemplateColumns.split(' '),
            ).to.have.length(width === 375 ? 1 : 3);
          });
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.get('nav[aria-label="Pagination"]').should(
            count === 5 ? 'not.exist' : 'be.visible',
          );
          cy.screenshot(`entities-${width}-${theme}-${count}`, {
            capture: 'fullPage',
          });
        });
  it('search, each filter, both filters, pagination, profile and browser back use the address only', () => {
    visit();
    choose('Entity kind', 'Company');
    cy.location('search').should('equal', '?kind=company');
    choose('Profile status', 'Claimed');
    cy.location('search').should('equal', '?kind=company&profile=claimed');
    cy.get('[aria-label="Entity results"]').should(
      'contain.text',
      'of 512 entities',
    );
    cy.get('nav[aria-label="Pagination"]').contains('Next').click();
    cy.location('search').should('contain', 'page=2');
    cy.get('[data-entity-card] a').first().invoke('attr', 'href').as('profile');
    cy.get('[data-entity-card] a').first().click();
    cy.location('pathname').should('match', /sample-entity/);
    cy.go('back');
    cy.location('search').should(
      'equal',
      '?kind=company&profile=claimed&page=2',
    );
    cy.get('[data-entity-card]').should('exist');
    cy.get('input[type="search"]').type('Sample entity 0', { delay: 10 });
    cy.location('search').should(
      'equal',
      '?q=Sample+entity+0&kind=company&profile=claimed',
    );
    cy.get('input[type="search"]').should('have.value', 'Sample entity 0');
    cy.contains('button', 'Reset filters').click();
    cy.location('search').should('equal', '');
    choose('Profile status', 'Not claimed');
    cy.location('search').should('equal', '?profile=unclaimed');
    cy.reload();
    cy.location('search').should('equal', '?profile=unclaimed');
  });
  it('out-of-range pages correct to the last page, including an empty catalogue', () => {
    visit(`${root}?page=999`);
    cy.location('search').should('equal', '?page=22');
    cy.get('[data-entity-card]').should('have.length', 8);
    fixture(0);
    visit(`${root}?page=999`);
    cy.location('search').should('equal', '');
    cy.contains('No entities yet').should('be.visible');
  });
  it('unknown and repeated parameters are corrected with a visible notice', () => {
    visit(`${root}?kind=company&kind=person&junk=yes&page=0`);
    cy.location('search').should('equal', '?kind=company');
    cy.contains('Some address settings were ignored').should('be.visible');
  });
  it('empty, stale, nothing matches, retry and busy states remain distinct', () => {
    fixture(0);
    visit();
    cy.contains('No entities yet').should('be.visible');
    fixture(512, true);
    visit();
    cy.contains('This list may be out of date').should('be.visible');
    visit(`${root}?q=missing`);
    cy.get('[aria-label="Entity results"]').should(
      'contain.text',
      '0 of 512 entities',
    );
    cy.contains('“missing”').should('be.visible');
    cy.contains('button', /^Clear search$/).click();
    cy.location('search').should('equal', '');
    fixture(512, false, true);
    visit();
    cy.contains('We could not load the entities').should('be.visible');
    cy.get('input[type="search"]').should('not.exist');
    fixture();
    cy.contains('button', 'Try again').click();
    cy.get('[data-entity-card]').should('have.length', 24);
    let releaseResponse!: () => void;
    const responseGate = new Cypress.Promise<void>((resolve) => {
      releaseResponse = resolve;
    });
    // Both the client read and its parallel RSC seed can complete this state.
    cy.intercept('GET', '**/entities?*', (req) => {
      req.continue(() => responseGate);
    }).as('loadingEntities');
    cy.intercept(
      { method: 'GET', pathname: root, query: { kind: 'company' } },
      (req) => req.continue(() => responseGate),
    );
    choose('Entity kind', 'Company');
    cy.contains('Loading entities…')
      .should('be.visible')
      .then(() => releaseResponse());
    cy.wait('@loadingEntities');
    cy.get('[data-entity-card]').should('have.length', 24);
  });
  it('switches to the table by keyboard, sorts a column, keeps the name in view and opens a profile', () => {
    cy.viewport(1024, 900);
    visit(`${root}?kind=company`);
    cy.contains('[role="group"] button', 'Cards').focus();
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.focused().should('have.text', 'Table');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('search').should('equal', '?view=table&kind=company');
    cy.get('[data-entity-card]').should('not.exist');
    cy.get('[data-entity-table] tbody tr').should('have.length', 50);
    cy.focused().should('have.text', 'Table');

    cy.contains('th button', 'Name').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.location('search').should('equal', '?view=table&kind=company&sort=name');
    cy.contains('th', 'Name').should('have.attr', 'aria-sort', 'ascending');
    cy.focused().should('contain.text', 'Name');
    cy.contains('th button', 'Name').click();
    cy.location('search').should('contain', 'dir=desc');
    cy.contains('th', 'Name').should('have.attr', 'aria-sort', 'descending');
    cy.reload();
    cy.contains('th', 'Name').should('have.attr', 'aria-sort', 'descending');

    cy.get('[data-entity-table] [data-table-scroll]').should(($box) => {
      expect($box[0].scrollWidth).to.be.greaterThan($box[0].clientWidth);
    });
    cy.get('[data-entity-table] [data-table-scroll]').scrollTo('right');
    cy.get('[data-entity-table] tbody tr').each(($row) => {
      const box = $row.closest('[data-table-scroll]')[0];
      const name = $row.find('td')[0].getBoundingClientRect();
      expect(name.left).to.be.closeTo(box.getBoundingClientRect().left, 2);
      expect($row[0].getBoundingClientRect().height).to.be.within(48, 100);
    });
    cy.get('[data-entity-table] tbody a').first().click();
    cy.location('pathname').should('match', /sample-entity/);
    cy.go('back');
    cy.location('search').should('contain', 'view=table');
    cy.get('[data-entity-table] tbody tr').should('have.length', 50);
  });
  it('fits all ten columns at the full page width', () => {
    cy.viewport(1440, 900);
    visit(`${root}?view=table`);
    cy.get('[data-entity-table] thead th').should('have.length', 10);
    cy.get('[data-entity-table] [data-table-scroll]').should(($box) => {
      expect($box[0].scrollWidth).to.be.at.most($box[0].clientWidth);
    });
    cy.screenshot('entities-table-1440', { capture: 'viewport' });
  });
  for (const locale of ['en', 'de', 'ja'])
    it(`${locale}: table rows are blocks at 375px and the page never scrolls sideways`, () => {
      cy.viewport(375, 1000);
      cy.visit(`/${locale}/cardano-treasury-funded-entities?view=table`);
      cy.get('[data-entity-hydrated=true]').should('exist');
      cy.get('[data-entity-table] table').should('not.be.visible');
      cy.get('[data-entity-table] li button').eq(2).click();
      cy.get('[data-entity-table] li dl:visible').should('have.length', 51);
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(375),
      );
      cy.screenshot(`entities-table-375-${locale}`, { capture: 'viewport' });
    });
  it('opens the network from its address, zooms, pans and returns, and keeps the filters in the other views', () => {
    fixture(5);
    cy.viewport(1280, 900);
    visit(`${root}?view=network&kind=company`);
    const layer = () => cy.get('[data-network-picture] [data-layer]');
    const start = 'translate(0,0) scale(1)';
    cy.get('[data-network-picture]').should('be.visible');
    cy.get('[data-node^="funder:"]').should('have.length', 6);
    cy.get('[role="status"]').should('contain.text', ' of 375 nodes showing');

    cy.get('button:has(.lucide-plus)').click();
    layer().invoke('attr', 'transform').should('contain', 'scale(1.5)');
    cy.get('button:has(.lucide-rotate-ccw)').click();
    layer().should('have.attr', 'transform', start);
    const mouse = { eventConstructor: 'PointerEvent', pointerType: 'mouse' };
    cy.get('[data-network-picture] svg')
      .trigger('pointerdown', 3, 300, { ...mouse, button: 0 })
      .trigger('pointermove', 63, 300, mouse)
      .trigger('pointerup', 63, 300, mouse);
    layer()
      .invoke('attr', 'transform')
      .should('match', /^translate\([1-9]/);
    cy.get('[data-network-picture]').focus();
    cy.press('0');
    layer().should('have.attr', 'transform', start);

    cy.contains('[role="group"] button', 'USDM').click();
    cy.location('search').should('contain', 'currency=USDM');
    cy.contains('[role="group"] button', /^List$/).click();
    cy.get('[data-network-row]').should('be.visible');
    cy.location('search').should('contain', 'show=list');
    cy.contains('[role="group"] button', 'Cards').click();
    cy.location('search').should('equal', '?kind=company');
    cy.get('[data-entity-card]').should('exist');
  });
  it('shows the network as a list first on a phone, and the existing error when it cannot load', () => {
    fixture(5);
    cy.viewport(375, 812);
    visit(`${root}?view=network`);
    cy.get('[data-network-row]').should('be.visible');
    cy.get('[data-network-picture]').should('not.exist');
    cy.contains('[role="group"] button', 'Picture').click();
    cy.get('[data-network-picture]').should('be.visible');
    fixture(5, false, true);
    visit(`${root}?view=network`);
    cy.contains('We could not load the entities').should('be.visible');
    fixture(5);
    cy.contains('button', 'Try again').click();
    cy.get('[data-network-row]').should('be.visible');
  });
  it('keyboard controls and live count are accessible', () => {
    visit();
    cy.get('input[type="search"]')
      .should('have.attr', 'aria-labelledby')
      .then((id) => cy.get(`[id="${id}"]`).should('be.visible'));
    cy.get('[role="combobox"]').first().focus().type('{downarrow}');
    cy.get('[role="listbox"]:visible').should('exist');
    cy.focused().trigger('keydown', { key: 'Escape' });
    cy.focused().should('have.attr', 'role', 'combobox');
    cy.get('[aria-label="Entity results"]').should(
      'have.attr',
      'aria-live',
      'polite',
    );
    cy.injectAxe();
    cy.checkA11y('main');
  });
  for (const locale of ['de', 'ja'])
    it(`${locale}: long labels reflow at 375px`, () => {
      cy.viewport(375, 1000);
      cy.visit(
        `/${locale}/cardano-treasury-funded-entities?kind=member_based_organisation`,
      );
      cy.get('[data-entity-hydrated=true]').should('exist');
      cy.get('[data-entity-card]').should('exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(375),
      );
      cy.get('[role="combobox"]').each(($el) => {
        const box = $el[0].getBoundingClientRect();
        expect(box.right).to.be.at.most(375);
        expect(box.left).to.be.at.least(0);
      });
      cy.screenshot(`entities-375-${locale}`, { capture: 'fullPage' });
    });
});
