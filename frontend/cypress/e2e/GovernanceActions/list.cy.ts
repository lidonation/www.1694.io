import 'cypress-axe';
const path = '/en/cardano-governance-actions';
const search = 'Search by title, action ID or transaction hash';
function visit(url = path, theme = 'light') {
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme, governanceActionView: 'govtool' }),
      );
    },
  });
  cy.get('[data-on-chain-list] input[type="search"]').should('be.visible');
  // Typing before hydration is lost: React never sees the server field's input.
  cy.get('[data-on-chain-list][data-on-chain-hydrated=true]').should('exist');
}
function visibleResults() {
  return cy.get(
    '[data-on-chain-list] [data-content-reveal] table:visible tbody > tr, [data-on-chain-list] [data-content-reveal] > ul:visible > li',
  );
}
function choose(label: string, option: string) {
  cy.get('[data-on-chain-list]')
    .find('[role="combobox"]:visible')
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
    .contains(new RegExp(`^${option}$`))
    .click();
}
describe('On chain action list (#417)', () => {
  beforeEach(() => {
    cy.intercept('**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
    cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
  });
  it('search/filter/page survive opening an action, Back and reload; clear preserves sort', () => {
    cy.viewport(1280, 1000);
    visit();
    cy.get(`input[type="search"][placeholder="${search}"]:visible`)
      .should('be.enabled')
      .focus();
    cy.focused().should('have.attr', 'type', 'search').type('Amaru');
    cy.location('search', { timeout: 10000 }).should('contain', 'q=Amaru');
    cy.get('[data-on-chain-list] input[type=search]:visible').should(
      'have.value',
      'Amaru',
    );
    choose('Status', 'Enacted');
    cy.location('search').should('contain', 'status=enacted');
    cy.contains('a', 'Next').click();
    cy.location('search').should('contain', 'page=2');
    visibleResults().first().find('a').first().click();
    cy.location('pathname').should('match', /\/gov_action1/);
    cy.go('back');
    cy.location('search')
      .should('contain', 'q=Amaru')
      .and('contain', 'status=enacted')
      .and('contain', 'page=2');
    cy.get('[data-on-chain-list] input[type="search"]:visible').should(
      'have.value',
      'Amaru',
    );
    cy.reload();
    cy.get('[data-on-chain-list][data-on-chain-hydrated=true]').should('exist');
    visibleResults().should('have.length', 10);
    choose('Sort by', 'Oldest first');
    cy.location('search')
      .should('contain', 'sort=oldest')
      .and('not.contain', 'page=');
    cy.contains('button', 'Clear filters').click();
    cy.location('search').should('equal', '?sort=oldest');
  });
  it('server-renders useful names, statuses, internal links and a real next-page anchor', () => {
    cy.request(path).then(({ body, headers }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(doc.body.textContent).to.contain(
        'Amaru browser acceptance action 1',
      );
      expect(doc.body.textContent).to.contain('Enacted');
      expect(
        doc.querySelector('a[href="/en/cardano-governance-actions?page=2"]'),
      ).not.to.equal(null);
      expect(headers['x-robots-tag']).to.equal(undefined);
      expect(
        doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      ).to.equal('index, follow');
    });
  });
  for (const width of [375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark'])
      it(`${width}px ${theme}: responsive results, keyboard menus, whole target and copy`, () => {
        cy.viewport(width, 1000);
        visit(path, theme);
        cy.get('html').invoke('attr', 'data-theme', theme);
        if (width >= 1024)
          cy.get('[data-on-chain-list] table').should('be.visible');
        else cy.get('[data-on-chain-list] table').should('not.be.visible');
        if (width === 768)
          cy.get('[data-on-chain-list] [data-content-reveal] > ul:visible')
            .should('have.css', 'grid-template-columns')
            .and('not.match', /^\d+(?:\.\d+)?px$/);
        visibleResults().should('have.length', 10);
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        for (const label of ['Type', 'Status', 'Sort by']) {
          cy.get('[data-on-chain-list] [role="combobox"]:visible')
            .filter(
              (_, el) =>
                el
                  .getAttribute('aria-labelledby')
                  ?.split(' ')
                  .some(
                    (id) =>
                      el.ownerDocument.getElementById(id)?.textContent ===
                      label,
                  ) ?? false,
            )
            .focus()
            .type('{downarrow}');
          cy.get('[role="listbox"]:visible').should('be.visible');
          cy.focused().trigger('keydown', { key: 'Escape' });
          cy.focused().should('have.attr', 'role', 'combobox');
        }
        cy.location('search').should('equal', '');
        cy.window().then((win) => {
          cy.wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves()).as(
            'copyId',
          );
        });
        visibleResults()
          .first()
          .within(() => {
            cy.get('button').first().click();
            cy.get('[role="status"]').should(
              'have.text',
              'Governance action ID copied',
            );
          });
        cy.get('@copyId').should('have.been.calledOnce');
        cy.injectAxe();
        cy.checkA11y('[data-on-chain-list]');
        cy.scrollTo('top');
        cy.screenshot(`actions-${width}-${theme}`, { capture: 'fullPage' });
        visibleResults()
          .first()
          .find('a')
          .first()
          .invoke('attr', 'href')
          .then((href) => {
            // Copy feedback can wrap and expire; compute the target at action time.
            visibleResults().first().click('center');
            cy.location('pathname').should('equal', href);
          });
      });
  it('a direct filtered URL matches the hydrated controls and noindex canonical', () => {
    const query = '?q=Amaru&type=info&status=enacted&sort=oldest&page=2';
    cy.request(path + query).then(({ body, headers }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(headers['x-robots-tag']).to.equal('noindex, follow');
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.equal(`https://www.1694.io${path}${query}`);
    });
    visit(path + query);
    cy.get('[data-on-chain-list] input[type="search"]:visible').should(
      'have.value',
      'Amaru',
    );
    cy.get('[data-on-chain-list]')
      .should('contain.text', 'Type: Info action')
      .and('contain.text', 'Status: Enacted');
    visibleResults().should('have.length', 3);
  });
});
