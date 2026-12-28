const hash = 'a'.repeat(64);

beforeEach(() => {
  // The detail page reads these in the browser; only its server read is timed here.
  for (const read of ['tally', 'response-records', 'answer-progress'])
    cy.intercept(`**/surveys/*/*/${read}*`, { statusCode: 503, body: {} });
  cy.intercept('GET', '**/surveys/govtool?*', { data: [], next_cursor: null });
  cy.intercept('GET', '**/surveys?*', (request) => request.continue());
});

afterEach(() => {
  cy.request(`${Cypress.expose('backendUrl')}/__release`);
});

for (const copy of [
  { locale: 'en', heading: 'Survey', loading: 'Loading the survey…' },
  { locale: 'sw', heading: 'Utafiti', loading: 'Inapakia utafiti…' },
]) {
  it(`${copy.locale}: keyboard navigation shows detail chrome before a fresh read`, () => {
    const base = `/${copy.locale}/cardano-governance-surveys`;
    const api = Cypress.expose('backendUrl');
    cy.viewport(375, 812);
    cy.intercept('**/auth/governance/session', {
      statusCode: 401,
      body: {},
    }).as('session');
    cy.visit(base);
    cy.wait('@session');
    cy.document().then((doc) => {
      doc.documentElement.dataset.surveyNavigation = 'same-document';
    });
    cy.contains('[data-survey-list] a:visible', 'Poll 0').should('be.visible');
    cy.request(`${api}/__hold`).its('body.revision').as('revision');
    cy.contains('[data-survey-list] a:visible', 'Poll 0').focus();
    cy.request(`${api}/__requests`).its('body').should('deep.equal', []);
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.get('[data-survey-detail-loading]').within(() => {
      cy.get('h1').should('have.text', copy.heading);
      cy.contains(copy.loading).should('be.visible');
      cy.get('button, [role="tablist"]').should('not.exist');
    });
    cy.document().should((doc) => {
      expect(doc.documentElement.dataset.surveyNavigation).to.equal(
        'same-document',
      );
      expect(doc.documentElement.scrollWidth).to.be.at.most(375);
    });
    cy.request(`${api}/__release`);
    cy.get('@revision').then((revision) => {
      cy.get('h1').should('have.text', `Preview fixture ${revision}`);
    });
    cy.get('[data-survey-detail-loading]').should('not.exist');
    cy.contains(
      'button',
      copy.locale === 'en' ? 'Answer this survey' : 'Jibu utafiti huu',
    ).should('not.exist');
    cy.request(`${api}/__requests`)
      .its('body')
      .should('deep.equal', [`/surveys/${hash}/0`]);
    // A new document must read again rather than reuse a public detail snapshot.
    cy.request(`${api}/__hold`).its('body.revision').as('revision');
    cy.request(`${api}/__release`);
    cy.reload();
    cy.get('@revision').then((revision) => {
      cy.get('h1').should('have.text', `Preview fixture ${revision}`);
    });
    // The proxy asks whether the survey exists before the page reads it (#879).
    cy.request(`${api}/__requests`)
      .its('body')
      .should('deep.equal', Array(2).fill(`/surveys/${hash}/0`));
  });
}

it('a verified stakeholder retains the viewer-dependent answer path after loading', () => {
  const api = Cypress.expose('backendUrl');
  const session = {
    role: 'stakeholder',
    credential: 'fixture-key',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  };
  cy.intercept('**/auth/governance/session', session).as('session');
  cy.intercept('GET', '**/auth/governance/roles', [session]);
  cy.visit('/en/cardano-governance-surveys');
  cy.wait('@session');
  cy.request(`${api}/__hold`);
  cy.contains('[data-survey-list] a:visible', 'Poll 0').focus();
  cy.press(Cypress.Keyboard.Keys.ENTER);
  cy.get('[data-survey-detail-loading]').should('be.visible');
  cy.request(`${api}/__release`);
  cy.contains('button', 'Answer this survey').click();
  cy.contains('button', 'Review').should('be.visible');
  cy.contains('Sign in').should('not.exist');
});

export {};
