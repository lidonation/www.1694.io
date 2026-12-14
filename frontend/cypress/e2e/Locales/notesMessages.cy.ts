import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';
import { notesPage } from '../../../src/tests/fixtures/profileNotes';
import {
  fixtureDRep,
  sampleNote,
  notesReads,
  visitNotes,
  noNotesOverflow,
} from '../../support/notesFixture';
beforeEach(() => {
  if (!Cypress.expose('notesLocalePublicSeed')) return;
  cy.request(
    'POST',
    `${Cypress.expose('backendUrl')}/__notes-locale-fixture?enabled=true`,
  );
});
afterEach(() => {
  if (!Cypress.expose('notesLocalePublicSeed')) return;
  cy.request(
    'POST',
    `${Cypress.expose('backendUrl')}/__notes-locale-fixture?enabled=false`,
  );
});
for (const [locale, messages] of Object.entries({ en, de, ja, sw, vi, zh })) {
  for (const width of [375, 1280]) {
    it(`${locale}: Notes, Write, reading, deletion and response hint at ${width}px`, () => {
      cy.viewport(width, 1000);
      notesReads();
      if (Cypress.expose('notesLocalePublicSeed')) {
        const ownerPage = notesPage(12, 10, '2', 12);
        ownerPage.reader = 'owner';
        ownerPage.notes[0].title = sampleNote.title;
        ownerPage.notes[1].title = 'Owner-only locale note';
        ownerPage.notes[1].sharing = 'myself';
        cy.intercept(
          'GET',
          `${Cypress.expose('backendUrl')}/notes/drep/7*`,
          ownerPage,
        );
      }
      cy.intercept('GET', '**/notes/7/single*', {
        ...sampleNote,
        visibility: 'everyone',
      });
      visitNotes(`/${locale}/dreps/${fixtureDRep}/notes`);
      cy.get('article[id^=note-card-]').should('have.length', 10);
      cy.contains('Maoni ya DRep 日本語', { timeout: 30000 }).should(
        'be.visible',
      );
      if (Cypress.expose('notesLocalePublicSeed')) {
        cy.contains('article[id^=note-card-]', 'Owner-only locale note', {
          timeout: 30000,
        }).should('be.visible');
        cy.get('article[id^=note-card-]').should('have.length', 10);
      }
      noNotesOverflow();
      visitNotes(`/${locale}/dreps/workflow/notes/new`);
      cy.get('#note-title', { timeout: 30000 }).should('be.enabled');
      cy.get('h1').should('have.text', messages.noteComposer.heading);
      cy.contains('label', messages.noteComposer.myself).should('be.visible');
      cy.contains(messages.noteDraft.draft).should('exist');
      cy.get('[data-note-composer-page]').should('not.have.attr', 'lang', 'en');
      noNotesOverflow();
      visitNotes(`/${locale}/dreps/${fixtureDRep}/notes/7`);
      cy.get('[data-note-detail] h1', { timeout: 30000 }).should(
        'have.text',
        'Maoni ya DRep 日本語',
      );
      cy.contains('Original response 日本語').should('be.visible');
      const hint = messages.noteResponses.hint.replace(
        '{addImage}',
        messages.noteResponses.addImage,
      );
      cy.contains(hint).should('exist');
      cy.get('button[aria-label]')
        .filter(
          (_, el) => el.textContent?.trim() === messages.noteDelete.deleteNote,
        )
        .filter(':visible')
        .first()
        .click();
      cy.get('[role=dialog]')
        .should('contain.text', messages.noteDelete.title)
        .and('not.have.attr', 'lang', 'en');
      cy.contains('[role=dialog] button', messages.noteDelete.cancel).click();
      noNotesOverflow();
      cy.screenshot(`notes-${locale}-${width}`, { capture: 'fullPage' });
    });
  }
}
