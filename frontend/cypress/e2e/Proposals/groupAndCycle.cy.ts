export {};
import 'cypress-axe';
const path = '/en/cardano-governance-proposals';
function visit(query = '', theme = 'light') {
  cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
  cy.visit(`${path}${query}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
      win.localStorage.setItem(
        'proposal_filters',
        JSON.stringify({ categories: ['Core'] }),
      );
      win.localStorage.setItem(
        'proposal_sort',
        JSON.stringify({ sort: 'budget', order: 'asc' }),
      );
    },
  });
}
function choose(label: string, value: string) {
  cy.contains('[role="combobox"]', `${label}:`).click();
  cy.contains('[role="option"]', value).click();
}
const frameFixture = (enabled: boolean) =>
  cy.request(
    'POST',
    `${Cypress.expose('backendUrl') as string}/__proposal-frame-fixture`,
    { enabled },
  );
describe('#376 group card and URL frame', () => {
  // Server rendering reads the frame before the browser can intercept it, so
  // the fixture API serves this spec; let it answer instead of the support
  // file's unstubbed-request guard.
  before(() => frameFixture(true));
  after(() => frameFixture(false));
  beforeEach(() => {
    cy.intercept(
      'GET',
      `${Cypress.expose('backendUrl') as string}/**`,
      (request) => request.continue(),
    );
  });
  it('server renders identity, cycle and useful rows with a normalized canonical', () => {
    cy.request({
      url: `${path}?group=nope&cycle=nope`,
      headers: { 'User-Agent': 'Twitterbot/1.0' },
    }).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      expect(
        [...doc.querySelectorAll('h1')].filter(
          (h) => h.textContent === 'Budget proposals',
        ),
      ).to.have.length(1);
      expect(doc.querySelector('#proposal-group-name')?.textContent).to.equal(
        'Intersect',
      );
      expect(
        doc.querySelector('[data-slot=proposal-cards] article')?.textContent,
      ).to.contain('Midgard');
      expect(
        doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).to.contain('group=intersect&cycle=cardano-budget-2026');
      expect(doc.querySelector('title')?.textContent).to.contain('Intersect');
    });
  });
  it('switches cycle and group, reloads, revisits a copied address and navigates Back without private filter state', () => {
    visit(
      '?group=intersect&cycle=2025-cardano-budget&search=Midgard&sort=budget&order=asc&onchain=linked&page=2&categories=Core',
    );
    choose('Cycle', 'Cardano Budget 2026');
    cy.location('search')
      .should('include', 'cycle=cardano-budget-2026')
      .and('not.include', 'page=2')
      .and('include', 'categories=Core');
    choose('Group', 'Amaru');
    cy.get('#proposal-group-name').should('have.text', 'Amaru');
    cy.location('search')
      .should('include', 'group=amaru')
      .and('include', 'search=Midgard')
      .and('include', 'sort=budget')
      .and('not.include', 'categories');
    cy.location('href').then((address) => {
      cy.reload();
      cy.get('#proposal-group-name').should('have.text', 'Amaru');
      cy.visit(`${path}?group=intersect&cycle=2025-cardano-budget`);
      cy.visit(address);
      cy.get('#proposal-group-name').should('have.text', 'Amaru');
      cy.go('back');
      cy.get('#proposal-group-name').should('have.text', 'Intersect');
    });
  });
  it('preserves actual menu selections through Back, Forward, reload and a shared address', () => {
    cy.visit('/en');
    cy.visit(`${path}?group=intersect&cycle=2025-cardano-budget`);
    cy.get('#proposal-group-name').should('have.text', 'Intersect');
    cy.location('search').should('include', 'cycle=2025-cardano-budget');
    cy.location('href').then((initial) => {
      choose('Group', 'Amaru');
      cy.get('#proposal-group-name').should('have.text', 'Amaru');
      cy.location('search').should('include', 'group=amaru');
      cy.location('href').then((amaru) => {
        cy.go('back');
        cy.location('href').should('equal', initial);
        cy.get('#proposal-group-name').should('have.text', 'Intersect');
        cy.contains('[role="combobox"]', 'Cycle:').should('contain', '2025');
        cy.go('forward');
        cy.location('href').should('equal', amaru);
        cy.get('#proposal-group-name').should('have.text', 'Amaru');
        cy.reload();
        cy.get('#proposal-group-name').should('have.text', 'Amaru');
        cy.go('back');
        cy.location('href').should('equal', initial);
        choose('Cycle', 'Cardano Budget 2026');
        cy.location('search').should('include', 'cycle=cardano-budget-2026');
        cy.go('back');
        cy.location('href').should('equal', initial);
        cy.contains('[role="combobox"]', 'Cycle:').should('contain', '2025');
        cy.go('forward');
        cy.location('search').should('include', 'cycle=cardano-budget-2026');
        cy.contains('[role="combobox"]', 'Cycle:').should('contain', '2026');
        cy.visit(amaru);
        cy.get('#proposal-group-name').should('have.text', 'Amaru');
        cy.location('href').should('equal', amaru);
      });
    });
  });
  for (const query of ['', '?group=unknown&cycle=unknown']) {
    it(`normalizes ${query || 'default scope'} without adding a history entry`, () => {
      cy.visit('/en');
      cy.visit(`${path}${query}`);
      cy.location('search')
        .should('include', 'group=intersect')
        .and('include', 'cycle=cardano-budget-2026');
      cy.get('#proposal-group-name').should('have.text', 'Intersect');
      cy.go('back');
      cy.location('pathname').should('equal', '/en');
      cy.go('forward');
      cy.location('search')
        .should('include', 'group=intersect')
        .and('include', 'cycle=cardano-budget-2026');
    });
  }
  it('normalizes unknown identities and unsupported filters once with notices and ignores saved legacy values', () => {
    visit('?group=pragma&cycle=nope&unknown-filter=x');
    cy.contains('Unknown group “pragma”').should('be.visible');
    cy.location('search')
      .should('include', 'group=intersect')
      .and('include', 'cycle=cardano-budget-2026')
      .and('not.include', 'unknown-filter');
    cy.location('search').should('not.include', 'categories=');
    cy.get('[data-slot=proposal-toolbar] input[type=search]').should(
      'have.value',
      '',
    );
    cy.window().then((win) => {
      expect(
        JSON.parse(win.localStorage.getItem('proposal_filters')!),
      ).to.deep.equal({ categories: ['Core'] });
      expect(
        JSON.parse(win.localStorage.getItem('proposal_sort')!),
      ).to.deep.equal({ sort: 'budget', order: 'asc' });
    });
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`shows the frame and named card controls at ${width}px ${theme}`, () => {
        cy.viewport(width, 1000);
        visit('?group=intersect&cycle=2025-cardano-budget', theme);
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.document().then((doc) => doc.fonts.ready);
        cy.get('[data-slot="group-card"] [role="combobox"]').should(
          'have.length',
          2,
        );
        cy.get('main h1').should('have.length', 1);
        cy.get('main a')
          .contains('Take part at Intersect')
          .should('have.attr', 'target', '_blank')
          .and('have.attr', 'rel', 'noopener noreferrer');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        cy.checkA11y('[data-slot="group-card"]');
        cy.contains('[role="combobox"]', 'Group:').focus();
        cy.contains('[role="combobox"]', 'Group:').trigger('keydown', {
          key: 'ArrowDown',
        });
        cy.get('[role="listbox"]').should('be.visible');
        cy.checkA11y('[data-slot="group-card"]');
        cy.focused().type('{esc}');
        cy.contains('[role="combobox"]', 'Group:').should('have.focus');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.screenshot(`376-frame-${width}-${theme}`);
      });
    }
  for (const [slug, name] of [
    ['amaru', 'Amaru'],
    ['cardano-builder-dao', 'Cardano Builder DAO'],
    ['alphagrowth', 'AlphaGrowth'],
  ]) {
    it(`${name} retains its true identity, logo and optional links without fabricated cycles`, () => {
      visit(`?group=${slug}`);
      cy.get('#proposal-group-name').should('have.text', name);
      cy.get('[data-slot="group-card"] img').should('have.attr', 'alt', '');
      if (slug === 'amaru') {
        cy.contains('Amaru maintainer committee').should('be.visible');
        cy.contains('a', 'A project of: PRAGMA').should(
          'have.attr',
          'href',
          'https://pragma.io/',
        );
      }
      if (slug === 'cardano-builder-dao')
        cy.contains('a', 'Member portal on Clarity').should(
          'have.attr',
          'target',
          '_blank',
        );
      else
        cy.get('[data-slot="group-card"] a.bg-action-primary').should(
          'not.exist',
        );
      cy.get('img').first().invoke('attr', 'src', '/missing-logo.png');
      cy.get('#proposal-group-name').should('be.visible');
      cy.injectAxe();
      cy.checkA11y('[data-slot="group-card"]');
    });
  }
});
