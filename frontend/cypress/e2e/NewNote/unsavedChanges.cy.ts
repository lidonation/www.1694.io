import 'cypress-axe';
import {
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';

const api = () => Cypress.expose('backendUrl');
function setup(theme = 'light') {
  cy.intercept('GET', `${api()}/**`, []);
  stubDRepSession();
  cy.intercept('GET', `${api()}/notes/7/single`, {
    id: 7,
    title: 'Saved title',
    content: 'Saved content here',
    tag: [],
    visibility: 'myself',
    createdAt: '2026-11-20T12:00:00Z',
  });
  return (win: Cypress.AUTWindow) => {
    setThemePreference(win, theme);
  };
}
function dialog() {
  return cy.get('[role="alertdialog"]');
}
function home() {
  return cy.get('header a[href="/en"]').first();
}

describe('Unsaved note changes (isolated API, no wallet extension)', () => {
  for (const update of [false, true])
    for (const theme of ['light', 'dark']) {
      it(`${update ? 'edit' : 'new'} keeps text and restores focus in ${theme}`, () => {
        cy.viewport(1280, 900);
        cy.visit(`/en/dreps/workflow/notes/${update ? '7/update' : 'new'}`, {
          onBeforeLoad: setup(theme),
        });
        cy.get('[data-testid="post-title-input"]')
          .should(($input) => expect($input).not.to.have.attr('readonly'))
          .should('be.enabled');
        if (update)
          cy.get('[data-testid="post-title-input"]').should(
            'have.value',
            'Saved title',
          );
        cy.get('[data-testid="post-title-input"]')
          .clear()
          .type('Unsaved note title');
        home().click();
        dialog()
          .should('be.visible')
          .and('contain.text', 'Leave without saving?');
        cy.contains('button', 'Keep editing').should('be.focused');
        cy.injectAxe();
        cy.checkA11y('[role="alertdialog"]');
        if (!update && theme === 'light')
          cy.screenshot('unsaved-note-dialog', { capture: 'viewport' });
        dialog().should(($dialog) => {
          expect($dialog[0].getBoundingClientRect().width).to.equal(480);
          expect(
            $dialog[0].ownerDocument.documentElement.scrollWidth,
          ).to.be.at.most(1280);
        });
        cy.contains('button', 'Keep editing').click();
        cy.get('[data-testid="post-title-input"]')
          .should('have.value', 'Unsaved note title')
          .and('be.focused');
        if (!update && theme === 'light') {
          cy.get('[data-testid="header-wallet-button"]').click();
          cy.contains('[role="menuitem"]', 'My voter page').click();
          dialog().should('be.visible');
          cy.contains('button', 'Keep editing').click();
          cy.get('[data-testid="post-title-input"]').should('be.focused');
        }
        home().click();
        cy.contains('button', 'Leave without saving').click();
        cy.location('pathname').should('eq', '/en');
        dialog().should('not.exist');
      });
    }
  it('browser Forward restores the history entry; accepting leaves once', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/workflow/notes/new', { onBeforeLoad: setup() });
    cy.get('[data-testid="post-title-input"]').should(
      'not.have.attr',
      'readonly',
    );
    home().click();
    cy.location('pathname').should('eq', '/en');
    cy.go('back');
    cy.location('pathname').should('include', '/notes/new');
    cy.get('[data-testid="post-title-input"]').type('History draft');
    cy.go('forward');
    dialog().should('be.visible');
    cy.location('pathname').should('include', '/notes/new');
    cy.contains('button', 'Keep editing').click();
    cy.get('[data-testid="post-title-input"]').should(
      'have.value',
      'History draft',
    );
    cy.go('forward');
    dialog().should('be.visible');
    cy.contains('button', 'Leave without saving').click();
    cy.location('pathname').should('eq', '/en');
    dialog().should('not.exist');
  });
  it('browser Back and the editor Cancel protect the previous page', () => {
    cy.viewport(1280, 900);
    cy.visit('/en', { onBeforeLoad: setup() });
    cy.get('[data-testid="header-wallet-button"]').should(
      'have.attr',
      'aria-label',
      'Wallet, connected',
    );
    cy.get('[data-testid="header-wallet-button"]').click();
    cy.contains('[role="menuitem"]', 'Write a note').click();
    cy.location('pathname').should('include', '/notes/new');
    cy.get('[data-testid="post-title-input"]').type('Back button draft');
    cy.go('back');
    dialog().should('be.visible');
    cy.location('pathname').should('include', '/notes/new');
    cy.contains('button', 'Keep editing').click();
    cy.contains('button', 'Cancel').click();
    dialog().should('be.visible');
    cy.contains('button', 'Leave without saving').click();
    cy.location('pathname').should('eq', '/en');
    dialog().should('not.exist');
  });
  it('fits the dialog at a narrow width with safe action first', () => {
    cy.viewport(375, 812);
    cy.visit('/en/dreps/workflow/notes/new', { onBeforeLoad: setup() });
    cy.get('[data-testid="post-title-input"]')
      .should(($input) => expect($input).not.to.have.attr('readonly'))
      .type('Mobile draft');
    home().click();
    dialog()
      .should('be.visible')
      .and(($d) =>
        expect($d[0].getBoundingClientRect().width).to.be.at.most(343),
      );
    cy.contains('button', 'Keep editing').should('be.focused').click();
    cy.get('[data-testid="post-title-input"]').should(
      'have.value',
      'Mobile draft',
    );
  });
});
