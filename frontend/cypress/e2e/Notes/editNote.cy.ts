import 'cypress-axe';
import {
  fixtureDRep as drep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
const stored = {
  id: 7,
  title: 'Questions for the audit team',
  content: 'Their answers are recorded here.',
  tag: ['Treasury'],
  visibility: 'delegators',
  version: 3,
  createdAt: '2026-07-07T00:00:00.000Z',
  publishedAt: '2026-07-07T00:00:00.000Z',
  editedAt: '2026-07-09T00:00:00.000Z',
  author: { drepId: 7, voterId: drep },
  links: [],
  uploads: [],
  comments: [{ comments: [{ comments: [] }] }, {}],
};
function visit(theme: string, note: object = stored) {
  const api = Cypress.expose('backendUrl');
  let cleared: Promise<void> = Promise.resolve();
  stubDRepSession();
  cy.intercept('GET', `${api}/auth/session`, (request) =>
    cleared.then(() =>
      request.reply({
        stakeKey: fixtureStake,
        loginMethod: 'cardano_signer',
        expiresAt: '2099-01-01T00:00:00.000Z',
      }),
    ),
  );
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
  cy.intercept('GET', `${api}/notes/7/single*`, (req) => {
    if (req.query.ownerOnly) expect(req.query.ownerOnly).to.eq('true');
    req.reply(note);
  }).as('read');
  cy.visit('/en/dreps/workflow/notes/7/update', {
    onBeforeLoad(win) {
      cleared = new Promise((resolve, reject) => {
        const deletion = win.indexedDB.deleteDatabase('profile-drafts');
        deletion.onsuccess = () => resolve();
        deletion.onerror = () => reject(deletion.error);
        deletion.onblocked = () =>
          reject(new Error('Fixture draft cleanup is blocked'));
      });
      win.cardano = {};
      setThemePreference(win, theme);
    },
  });
  cy.get('form').should('have.attr', 'data-draft-ready', 'true');
  cy.get('#note-title').should('be.enabled').and('have.value', stored.title);
}
for (const width of [375, 1280])
  for (const theme of ['light', 'dark'])
    describe(`Edit note ${width}px ${theme}`, () => {
      beforeEach(() => cy.viewport(width, 900));
      it('declines then confirms widening, protects focus, sends editable-only version and lands on Changes saved', () => {
        const api = Cypress.expose('backendUrl');
        let writes = 0;
        cy.intercept('POST', `${api}/notes/7/update`, (req) => {
          writes++;
          expect(req.body).to.deep.equal({
            title: stored.title,
            content: stored.content,
            tag: stored.tag,
            visibility: 'everyone',
            version: 3,
            links: [],
            attachments: [],
          });
          req.reply({ id: 7, version: 4 });
        }).as('save');
        visit(theme);
        cy.get('h1').should('have.length', 1).and('have.text', 'Edit note');
        if (width === 375) cy.get('h1').should('have.css', 'font-size', '28px');
        cy.contains('label', 'Everyone —').click();
        cy.contains('anyone can read it and its 3 responses').should(
          'be.visible',
        );
        cy.get('form').contains('button', 'Save changes').click();
        cy.get('[role=dialog]').should('be.visible');
        cy.contains('button', 'Keep delegators only').should('be.focused');
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.contains('button', 'Share with everyone').should('be.focused');
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.contains('button', 'Keep delegators only').should('be.focused');
        cy.focused().closest('[role=dialog]').should('exist');
        cy.contains('button', 'Keep delegators only').click();
        cy.get('#note-sharing').should('be.focused');
        cy.get(
          '[role=radio][data-state=checked], [role=radio][aria-checked=true]',
        ).should('have.attr', 'aria-checked', 'true');
        cy.then(() => expect(writes).to.eq(0));
        cy.contains('label', 'Everyone —').click();
        cy.get('form').contains('button', 'Save changes').click();
        cy.get('body').type('{esc}');
        cy.get('[role=dialog]').should('not.exist');
        cy.contains('label', 'Everyone —').click();
        cy.get('form').contains('button', 'Save changes').click();
        cy.get('[role=dialog]').screenshot(`edit-note-share-${width}-${theme}`);
        cy.injectAxe();
        cy.checkA11y('[role=dialog]', {
          includedImpacts: ['critical', 'serious'],
        });
        cy.contains('button', 'Keep delegators only').click();
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('[data-note-composer-page]:visible').screenshot(
          `edit-note-${width}-${theme}`,
        );
        cy.checkA11y('form', { includedImpacts: ['critical', 'serious'] });
        cy.contains('label', 'Everyone —').click();
        cy.get('form').contains('button', 'Save changes').click();
        cy.contains('button', 'Share with everyone').click();
        cy.wait('@save');
        cy.location('pathname').should('eq', `/en/dreps/${drep}/notes/7`);
        cy.contains('[role=status]', 'Changes saved').should('be.visible');
        cy.then(() => expect(writes).to.eq(1));
      });
    });
describe('Edit note recovery', () => {
  it('keeps unsent text after a conflict and offers the current note', () => {
    cy.intercept('POST', `${Cypress.expose('backendUrl')}/notes/7/update`, {
      statusCode: 409,
      body: { currentVersion: 4 },
    });
    visit('light');
    cy.get('#note-title').clear().type('My unsent changes');
    cy.contains('button', 'Save changes').click();
    cy.contains('changed or was deleted').should('be.visible');
    cy.get('#note-title').should('have.value', 'My unsent changes');
    cy.contains('a', 'View the current version')
      .should('have.attr', 'href', `/en/dreps/${drep}/notes/7`)
      .click();
    cy.get('[role=alertdialog]').should('be.visible');
    cy.contains('button', 'Keep editing').should('be.focused');
    cy.contains('button', 'Leave without saving').click();
    cy.location('pathname').should('eq', `/en/dreps/${drep}/notes/7`);
    cy.get('[role=alertdialog]').should('not.exist');
    cy.get('[data-note-detail] h1').should('have.text', stored.title);
  });
  it('uses Note published for the first publication of an only-me note', () => {
    cy.intercept('POST', `${Cypress.expose('backendUrl')}/notes/7/update`, {
      id: 7,
      version: 4,
    });
    visit('light', {
      ...stored,
      visibility: 'myself',
      publishedAt: null,
      comments: [],
    });
    cy.contains('button', 'Save for only me').should('be.visible');
    cy.contains('label', 'Everyone —').click();
    cy.contains('button', 'Save changes').click();
    cy.location('pathname').should('eq', `/en/dreps/${drep}/notes/7`);
    cy.contains('[role=status]', 'Note published').should('be.visible');
    cy.contains('[role=status]', 'Changes saved').should('not.exist');
  });
});
