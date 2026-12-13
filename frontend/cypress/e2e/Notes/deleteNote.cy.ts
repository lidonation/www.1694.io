import 'cypress-axe';
import {
  fixtureDRep as drep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
const path = `/en/dreps/${drep}/notes`;
function setup(
  surface: 'card' | 'detail' | 'edit',
  theme = 'light',
  failures = 0,
) {
  const api = Cypress.expose('backendUrl');
  expect(new URL(api).hostname, 'isolated local fixture only').to.equal(
    '127.0.0.1',
  );
  cy.request('POST', `${api}/__note-delete-reset?failures=${failures}`);
  for (const route of [
    '/notes/7/single*',
    '/comments/7/note*',
    '/reactions/7/note',
  ])
    cy.intercept('GET', `${api}${route}`, (req) => {
      req.continue();
    });
  cy.intercept('GET', `${api}/notes/drep/7*`, (req) => {
    req.headers['x-note-delete-reader'] = 'owner';
    req.continue();
  });
  cy.intercept('DELETE', `${api}/notes/7`, (req) => {
    req.continue();
  });
  cy.intercept('GET', `${api}/dreps/*/voter`, {
    view: drep,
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
  stubDRepSession();
  cy.intercept('GET', `${api}/auth/oauth/providers*`, []);
  cy.intercept('GET', `${api}/voters/*/delegation`, {});
  cy.intercept('GET', `${api}/misc/stake-addr/*/payment`, []);
  const destination = {
    edit: '/en/dreps/workflow/notes/7/update',
    detail: `${path}/7`,
    card: path,
  }[surface];
  cy.visit(destination, {
    onBeforeLoad(win) {
      win.cardano = {};
      setThemePreference(win, theme);
    },
  });
  // The server-rendered public list precedes restored session/claim checks.
  cy.get('button[aria-label^="Delete"]', { timeout: 30000 })
    .filter('[aria-label$=": Treasury"]')
    .should('be.visible');
}
function open() {
  cy.get('button[aria-label^="Delete"]')
    .filter('[aria-label$=": Treasury"]')
    .click();
  cy.get('[role=dialog]').should('be.visible');
}
function state(deletes: number, deleted: boolean) {
  cy.request(`${Cypress.expose('backendUrl')}/__note-delete-state`)
    .its('body')
    .should('deep.equal', { deletes, deleted });
}
for (const width of [375, 768, 1280, 1536, 1920])
  for (const theme of ['light', 'dark']) {
    describe(`Delete note ${width}px ${theme}`, () => {
      beforeEach(() => cy.viewport(width, 900));
      it('safely confirms from a card, restores focus on cancel, removes counts and makes the old address unavailable', () => {
        setup('card', theme);
        cy.contains('Showing 3 of 3').should('be.visible');
        open();
        cy.get('[role=dialog]')
          .should('contain.text', '8 responses and its reactions')
          .and('contain.text', 'It is on chain and stays there.');
        cy.contains('[role=dialog] button', 'Cancel').should('be.focused');
        cy.get('[role=dialog]').should((dialog) => {
          const box = dialog[0].getBoundingClientRect();
          expect(box.width).to.be.closeTo(
            Math.min(
              dialog[0].ownerDocument.body.getBoundingClientRect().width - 32,
              width >= 1536 ? 520 : 480,
            ),
            1,
          );
          expect(box.left + box.width / 2).to.be.closeTo(
            dialog[0].ownerDocument.body.getBoundingClientRect().width / 2,
            1,
          );
        });
        state(0, false);
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().closest('[role=dialog]').should('exist');
        cy.get('body').type('{esc}');
        cy.get('[role=dialog]').should('not.exist');
        cy.get('button[aria-label="Delete: Treasury"]').should('be.focused');
        state(0, false);
        open();
        cy.injectAxe();
        cy.checkA11y('[role=dialog]', {
          includedImpacts: ['critical', 'serious'],
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('[role=dialog]').screenshot(`delete-confirm-${width}-${theme}`);
        cy.contains('[role=dialog] button', /^Delete note$/).click();
        cy.location('pathname').should('eq', path);
        cy.contains('Note deleted.').should('be.visible');
        cy.contains(
          '“Treasury” has been removed. Nobody can open it any more.',
        ).should('be.visible');
        cy.get('#note-card-7').should('not.exist');
        cy.contains('Showing 2 of 2').should('be.visible');
        cy.contains('button', 'Everyone · 0').should('be.visible');
        cy.contains('button', 'Delegators only · 1').should('be.visible');
        cy.contains('button', 'Only you · 1').should('be.visible');
        cy.contains('Note deleted.').should('not.be.focused');
        cy.get('[aria-live=polite]')
          .filter(':contains("Note deleted.")')
          .should((banner) => {
            if (width >= 1536)
              expect(banner[0].getBoundingClientRect().width).to.be.at.most(
                720,
              );
          });
        cy.get('main').screenshot(`note-deleted-${width}-${theme}`);
        state(1, true);
        cy.visit(`${path}/7`);
        cy.contains('h1', 'This note is not available.').should('be.visible');
      });
    });
  }
describe('Other entry points and recovery', () => {
  it('Manage on the note returns to the owner list after confirmation', () => {
    setup('detail');
    open();
    state(0, false);
    cy.contains('[role=dialog] button', /^Delete note$/).click();
    cy.location('pathname').should('eq', path);
    cy.contains('Note deleted.').should('be.visible');
    cy.contains('Showing 2 of 2').should('be.visible');
    state(1, true);
  });
  it('Edit returns to the owner list and clears only this edit draft', () => {
    setup('edit');
    cy.get('#note-title').clear().type('Unsaved edit');
    open();
    cy.get('[role=dialog]').should('contain.text', 'Treasury');
    state(0, false);
    cy.contains('[role=dialog] button', /^Delete note$/).click();
    cy.location('pathname').should('eq', path);
    cy.contains('Note deleted.').should('be.visible');
    cy.window().then(
      (win) =>
        new Cypress.Promise<void>((resolve, reject) => {
          const open = win.indexedDB.open('profile-drafts', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const read = db
              .transaction('drafts')
              .objectStore('drafts')
              .get([1, 0, fixtureStake, drep, 'note', '7']);
            read.onerror = () => reject(read.error);
            read.onsuccess = () => {
              expect(read.result).to.equal(undefined);
              db.close();
              resolve();
            };
          };
        }),
    );
    state(1, true);
  });
  it('failure keeps the note; Escape is refused while pending; Try again succeeds', () => {
    cy.viewport(1536, 900);
    setup('card', 'dark', 1);
    cy.intercept('DELETE', `${Cypress.expose('backendUrl')}/notes/7`, (req) =>
      req.continue((res) => {
        res.setDelay(600);
      }),
    ).as('delete');
    open();
    cy.contains('[role=dialog] button', /^Delete note$/).click();
    cy.get('body').type('{esc}');
    cy.get('[role=dialog]').should('be.visible');
    cy.wait('@delete');
    cy.contains(
      '[role=dialog]',
      'The note is unchanged and still visible.',
    ).should('be.visible');
    cy.get('#note-card-7').should('exist');
    cy.get('[role=dialog]').should((dialog) => {
      const box = dialog[0].getBoundingClientRect();
      expect(box.width).to.be.closeTo(520, 1);
      expect(box.left + box.width / 2).to.be.closeTo(
        dialog[0].ownerDocument.body.getBoundingClientRect().width / 2,
        1,
      );
    });
    state(1, false);
    cy.get('[role=dialog]').screenshot('delete-failed-1536-dark');
    cy.contains('[role=dialog] button', 'Try again').click();
    cy.wait('@delete');
    cy.contains('Note deleted.').should('be.visible');
    state(2, true);
  });
});
