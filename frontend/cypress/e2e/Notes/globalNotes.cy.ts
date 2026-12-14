const root = '[data-global-notes]';
const notesApi = () =>
  Cypress.expose('globalNotesApi')
    ? `${Cypress.expose('globalNotesApi')}/api`
    : Cypress.expose('backendUrl');
describe('Global Notes URL lifecycle', () => {
  beforeEach(() => {
    const api = notesApi();
    cy.intercept('GET', `${api}/notes/all*`, (req) => req.continue());
    cy.intercept('GET', `${api}/notes/*/single*`, (req) => req.continue());
    cy.intercept('GET', `${api}/notes/drep/7*`, (req) => req.continue());
    cy.intercept('GET', `${api}/dreps/*/voter`, {
      view: 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
      drep_id: 7,
      drep_name: 'Ada Lovelace',
      type: 'drep',
      active: true,
    });
    cy.intercept('GET', `${api}/dreps/*/metadata`, {});
    cy.intercept('GET', `${api}/dreps/*/governance-participation`, {
      statusCode: 503,
      body: {},
    });
    cy.intercept('GET', `${api}/comments/*/note*`, {
      comments: [],
      total: 0,
      nextOffset: null,
    });
    cy.intercept('GET', `${api}/reactions/*/note`, []);
    cy.request(
      `${Cypress.expose('globalNotesApi') || Cypress.expose('backendUrl')}/__global-notes-fixture?mode=public`,
    );
  });
  it('loads ten older cards once, replaces history, focuses and announces, then restores after detail and Back', () => {
    cy.intercept('GET', `${notesApi()}/notes/all?page=2`, (req) => {
      req.continue();
    }).as('pageRead');
    cy.visit('/en/dreps/notes?network=preview');
    cy.get(`${root} article`).should('have.length', 10);
    cy.window().then((win) => {
      const length = win.history.length;
      cy.contains(`${root} a`, 'Show older notes')
        .should('be.visible')
        .should('not.have.attr', 'aria-disabled', 'true')
        .focus()
        .should('have.focus');
      cy.press(Cypress.Keyboard.Keys.ENTER);
      cy.wait('@pageRead').then(({ response }) => {
        expect(response?.statusCode).to.eq(200);
        expect(response?.body.page).to.eq(2);
      });
      cy.get(root).should('not.contain.text', 'We could not load older notes');
      cy.get(`${root} article`).should('have.length', 20);
      cy.get('#note-card-20').should('have.focus');
      cy.contains(root, '10 older notes added.');
      cy.window().its('history.length').should('eq', length);
    });
    cy.location('search')
      .should('contain', 'page=2')
      .and('contain', 'network=preview');
    cy.get(`${root} a[rel="next"]`).should('not.exist');
    cy.contains('#note-card-20 h3 a', 'Older note 20').click();
    cy.location('search', { timeout: 120000 })
      .should('contain', 'notesFrom=global')
      .and('contain', 'notesPage=2');
    cy.get('[data-note-detail]', { timeout: 120000 }).should(
      'contain.text',
      'Full readable note body.',
    );
    cy.get('[data-note-detail] a[href*="/dreps/notes?page=2"]').should(
      'have.length.at.least',
      1,
    );
    cy.go('back');
    cy.get(`${root} article`).should('have.length', 20);
    cy.get('#note-card-20').should('have.focus');
    cy.reload();
    cy.get(`${root} article`).should('have.length', 20);
  });
  it('restores a pasted page URL and bounds excessive values; localized author links remain on the configured network', () => {
    cy.visit('/de/dreps/notes?page=2&network=preview');
    cy.get(`${root} article`).should('have.length', 20);
    cy.get(`${root} article a`)
      .first()
      .should('have.attr', 'href')
      .and('match', /^\/de\/dreps\/.+\/notes/);
    cy.get(`${root} article a`)
      .first()
      .should('have.attr', 'href')
      .and('contain', 'network=preview');
    cy.get(`${root} article a`).first().click();
    cy.location('pathname', { timeout: 120000 }).should(
      'match',
      /^\/de\/dreps\/drep.+\/notes$/,
    );
    cy.location('search').should('contain', 'network=preview');
    cy.go('back');
    cy.get(`${root} article`).should('have.length', 20);
    cy.visit('/en/dreps/notes?page=9999999999999999999');
    cy.get(`${root} article`).should('have.length', 20);
    cy.get(`${root} a[rel="next"]`).should('not.exist');
    cy.visit('/en/dreps/notes?page=bad');
    cy.get(`${root} article`).should('have.length', 10);
  });
});
