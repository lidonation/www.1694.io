import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';
import {
  setThemePreference,
  stubAccountReads,
  stubDRepSession,
} from '../../support/accountFixtures';

const profile = '/en/cardano-treasury-funded-entities/kijani-labs';
const description =
  'We build open-source tooling for stake pool operators in East Africa.';
// Streamed SSR may retain an inert copy; target the one visible control.
const visible = (selector: string) =>
  cy
    .get(selector, { timeout: 10000 })
    .filter(':visible')
    .should('have.length', 1);
// The stateful copy of the details API answers these; every other call stays stubbed.
function signIn() {
  stubAccountReads();
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  // A signed-in account menu also asks for its donor names (#575).
  cy.intercept('GET', '**/donor-names/mine', []);
  stubDRepSession();
  const api = Cypress.expose('backendUrl');
  for (const path of [
    '/entities/kijani-labs/me',
    '/entities/kijani-labs/details',
    '/entities/kijani-labs',
    '/entity-review/queues',
    '/entity-review/details*',
    '/entity-review/details/entities/*/decisions',
  ])
    cy.intercept(`${api}${path}`, (request) => request.continue());
}
function noOverflow(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
}

describe('editing an entity’s details (#515)', () => {
  const fixture = (enabled: boolean) =>
    cy.request(
      'POST',
      `${Cypress.expose('backendUrl')}/__entity-edit-fixture`,
      { enabled },
    );
  beforeEach(() => fixture(true));
  afterEach(() => fixture(false));
  for (const width of [375, 1280])
    it(`${width}px: the manager's form, grouped, with no overflow`, () => {
      cy.viewport(width, 900);
      signIn();
      cy.visit(`${profile}/edit`, {
        onBeforeLoad: (win) => setThemePreference(win, 'light'),
      });
      cy.contains('h2', 'Checked before it shows', { timeout: 10000 }).should(
        'be.visible',
      );
      cy.contains('h2', 'Shows at once').should('be.visible');
      visible('input[name="name"]').should('have.value', 'Kijani Labs');
      cy.injectAxe();
      cy.checkA11y('main', wcagAaScan);
      noOverflow(width);
    });

  it('a description shows at once; a new name waits until a reviewer approves it', () => {
    cy.viewport(1280, 900);
    signIn();
    cy.visit(`${profile}/edit`);
    visible('textarea[name="description"]').type(description, { delay: 0 });
    visible('input[name="name"]').clear().type('Kijani Labs Ltd');
    cy.contains('button:visible', 'Save changes').click();
    cy.get('[data-entity-edit-result="saved"]')
      .should('contain.text', 'Description now shows on your profile.')
      .and(
        'contain.text',
        'Your new name waits for a person at Lido Nation: the profile shows the old one until then.',
      );
    cy.get('[data-detail-waiting="name"]')
      .should('contain.text', 'Waiting for review since')
      .and('contain.text', 'Until then the profile shows: Kijani Labs');

    cy.visit(profile);
    cy.get('main h1').should('have.text', 'Kijani Labs');
    cy.get('main').should('contain.text', description);

    cy.visit('/en/entity-review/changes');
    cy.location('pathname').should('eq', '/en/review/changes');
    cy.contains('h1', 'Changes waiting').should('be.visible');
    cy.contains('table a', 'Kijani Labs').click();
    cy.contains('h1', 'Changes to Kijani Labs').should('be.visible');
    cy.contains('[data-review-change="name"]', 'Kijani Labs Ltd').within(() =>
      cy.contains('label', 'Approve').click(),
    );
    cy.contains('[data-review-writes]', 'Name changed from');
    cy.contains('button', 'Save decisions').click();
    cy.contains('Decisions saved').should('be.visible');
    cy.contains('Name shows on the profile now and is in the Record.');
    cy.get('head meta[name="robots"]')
      .should('have.attr', 'content')
      .and('contain', 'noindex');

    cy.visit(profile);
    cy.get('main h1').should('have.text', 'Kijani Labs Ltd');
  });

  it('a logo without the rights statement cannot be saved, by keyboard', () => {
    cy.viewport(1280, 900);
    signIn();
    cy.visit(`${profile}/edit`);
    const png = Cypress.Buffer.alloc(64);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png.writeUInt32BE(512, 16);
    png.writeUInt32BE(512, 20);
    cy.get('[data-entity-logo-input]').selectFile(
      { contents: png, fileName: 'logo.png', mimeType: 'image/png' },
      { force: true },
    );
    cy.contains('Chosen: logo.png').should('be.visible');
    cy.intercept('PATCH', '**/entities/kijani-labs/details', () => {
      throw new Error('A logo without the rights statement was sent');
    });
    visible('input[name="name"]').focus().type('{enter}');
    cy.contains('Tick the statement above to upload this logo.').should(
      'be.visible',
    );
    cy.focused().should('have.attr', 'data-entity-edit-errors');
  });
});
