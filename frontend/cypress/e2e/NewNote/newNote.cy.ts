import 'cypress-axe';
import {
  fixtureDRep as drep,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
const savedNote = {
  id: 7,
  title: 'Sample title',
  content: 'This is a new note.',
  tag: ['sample'],
  visibility: 'everyone',
  createdAt: '2026-11-20T12:00:00Z',
  author: { drepId: 7, voterId: drep },
  links: [],
  uploads: [],
};
function visit(theme: string) {
  const api = Cypress.expose('backendUrl');
  stubDRepSession();
  cy.intercept('GET', `${api}/reactions/7/note`, []);
  cy.intercept('GET', `${api}/comments/7/note?*`, {
    comments: [],
    total: 0,
    nextOffset: null,
  });
  cy.intercept('GET', `${api}/auth/oauth/providers*`, []);
  cy.intercept('GET', `${api}/voters/*/delegation`, {});
  cy.intercept('GET', `${api}/dreps/*/voter`, {
    view: drep,
    drep_id: 7,
    drep_name: 'Ada Lovelace',
  });
  cy.intercept('GET', `${api}/misc/stake-addr/*/payment`, []);
  cy.intercept('GET', `${api}/notes/7/single`, savedNote);
  cy.intercept('GET', `${api}/reactions/7/note`, []);
  cy.intercept('GET', `${api}/comments/7/note?*`, {
    comments: [],
    total: 0,
    nextOffset: null,
  });
  cy.visit('/en/dreps/workflow/notes/new', {
    onBeforeLoad(win) {
      win.cardano = {};
      setThemePreference(win, theme);
    },
  });
  cy.get('#note-title').should('be.enabled');
}
for (const width of [320, 375, 768, 1280, 1536])
  for (const theme of ['light', 'dark']) {
    describe(`Write a note ${width}px ${theme}`, () => {
      beforeEach(() => cy.viewport(width, 900));
      it('validates accessibly, previews safely, preserves unsaved work and publishes to the note with its banner', () => {
        cy.intercept(
          'POST',
          `${Cypress.expose('backendUrl')}/notes/new`,
          (req) => {
            expect(req.body).to.deep.equal({
              title: savedNote.title,
              content: savedNote.content,
              tag: ['sample'],
              visibility: 'everyone',
              links: [],
              attachments: [],
              profile: drep,
              idempotencyKey: req.body.idempotencyKey,
            });
            expect(req.body.idempotencyKey).to.be.a('string');
            expect(req.body).not.to.have.property('drep');
            expect(req.body).not.to.have.property('stake_addr');
            req.reply({ noteAdded: 7 });
          },
        ).as('create');
        visit(theme);
        cy.get('h1').should('have.length', 1).and('have.text', 'Write a note');
        if (width === 375) cy.get('h1').should('have.css', 'font-size', '28px');
        cy.contains('button', 'Publish note').click();
        cy.get('form [role=alert]').first().should('be.focused');
        cy.get('#note-title').type(savedNote.title).blur();
        cy.get('#note-text').type(savedNote.content).blur();
        cy.get('#note-tags').type('sample{enter}');
        if (width < 1536) cy.contains('[role=tab]', 'Preview').click();
        cy.contains('This is how readers will see the text.').should(
          'be.visible',
        );
        cy.get('[data-user-content]').should('contain.text', savedNote.content);
        if (width < 1536) cy.contains('[role=tab]', 'Write').click();
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('[data-note-composer-page]')
          .filter(':visible')
          .should('have.length', 1)
          .screenshot(`write-note-${width}-${theme}`);
        cy.injectAxe();
        cy.checkA11y('form', { includedImpacts: ['critical', 'serious'] });
        cy.get('header a[href="/en"]').first().click();
        cy.get('[role=alertdialog]').should('be.visible');
        cy.contains('button', 'Keep writing').click();
        cy.get('#note-title').should('have.value', savedNote.title);
        cy.contains('button', 'Publish note').click();
        cy.wait('@create');
        cy.location('pathname').should('eq', `/en/dreps/${drep}/notes/7`);
        cy.contains(
          '[role=status]',
          'Your delegators have been notified.',
        ).should('be.visible');
        cy.get('[data-note-detail] h1').should('have.text', savedNote.title);
        cy.get('[role=alertdialog]').should('not.exist');
      });
    });
  }
describe('Add a link', () => {
  it('refuses insecure addresses, accepts HTTPS and returns keyboard focus', () => {
    visit('light');
    cy.contains('button', 'Add a link').click();
    cy.contains('label', 'Link text').click();
    cy.focused().type('Source');
    cy.contains('label', 'HTTPS address').click();
    cy.focused().type('http://example.org');
    cy.contains('button', 'Use this link').click();
    cy.contains('Enter link text (up to 255 characters)').should('be.visible');
    cy.contains('label', 'HTTPS address').click();
    cy.focused().clear().type('javascript:alert(1)');
    cy.contains('button', 'Use this link').click();
    cy.contains('Enter link text (up to 255 characters)').should('be.visible');
    cy.contains('label', 'HTTPS address').click();
    cy.focused().clear().type('https://example.org/source');
    cy.contains('button', 'Use this link').click();
    cy.contains('example.org').should('be.visible');
    cy.contains('button', 'Add a link').should('be.focused');
    cy.contains('button', 'Add a link').click();
    cy.get('[role=dialog]').should('be.visible').screenshot('note-add-link');
    cy.get('body').type('{esc}');
    cy.get('[role=dialog]').should('not.exist');
    cy.contains('button', 'Add a link').should('be.focused');
  });
});

describe('Long attachment names and tags', () => {
  it('keeps the complete accessible names without overflowing a phone', () => {
    cy.viewport(375, 900);
    visit('light');
    const name = 'x'.repeat(220) + '.gif';
    const api = Cypress.expose('backendUrl');
    cy.intercept('POST', `${api}/attachments/add`, {
      id: 11,
      publicId: '11111111-1111-4111-8111-111111111111',
      name,
      mediaType: 'image/gif',
      sizeBytes: 6,
      url: '/attachments/files/11111111-1111-4111-8111-111111111111',
    }).as('upload');
    cy.get('input[type=file]').selectFile(
      {
        contents: Cypress.Buffer.from('GIF89a'),
        fileName: name,
        mimeType: 'image/gif',
      },
      { force: true },
    );
    cy.wait('@upload');
    cy.get('button[aria-label]')
      .filter((_, el) => el.getAttribute('aria-label') === `Remove ${name}`)
      .should('have.text', 'Remove');
    const tag = 'LongTag'.repeat(9);
    cy.get('#note-tags').type(`${tag}{enter}`);
    cy.get('button[aria-label]')
      .filter((_, el) => el.getAttribute('aria-label') === `Remove ${tag}`)
      .should('be.visible');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(375),
    );
    cy.get('[data-note-composer-page]')
      .filter(':visible')
      .should('have.length', 1)
      .screenshot('write-note-long-file-and-tag');
  });
});
