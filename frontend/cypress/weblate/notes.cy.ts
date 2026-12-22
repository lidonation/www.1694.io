import { formattedView } from '../support/markdownEditor';
import {
  fixtureDRep,
  notesReads,
  visitNotes,
  noNotesOverflow,
} from '../support/notesFixture';
for (const width of [375, 1280]) {
  describe(`Notes English review context ${width}px`, () => {
    beforeEach(() => {
      cy.viewport(width, 720);
      notesReads();
    });
    it('captures the list, figures, reader and response/removal/deletion states', () => {
      visitNotes(`/en/dreps/${fixtureDRep}/notes`, true);
      cy.get('article[id^=note-card-]').should('have.length', 10);
      noNotesOverflow();
      cy.weblate('notes-list');
      cy.contains('button', 'About notes').click();
      cy.weblate('notes-about');
      visitNotes(`/en/dreps/${fixtureDRep}/notes/7`, true);
      cy.get('[data-note-detail] h1').should(
        'have.text',
        'Maoni ya DRep 日本語',
      );
      formattedView().should('be.visible');
      noNotesOverflow();
      cy.weblate('notes-reading');
      cy.get('[data-response-id=11]').contains('button', 'Remove').click();
      cy.get('[role=dialog]').should('contain.text', 'Remove your response?');
      cy.weblate('notes-remove-response');
      cy.contains('[role=dialog] button', 'Cancel').click();
      formattedView().type('A response to preview.');
      cy.contains('button', /^Preview$/).click();
      cy.weblate('notes-response-preview');
      cy.contains('button', /^Edit$/).click();
      cy.intercept('DELETE', '**/notes/7', { statusCode: 503, body: {} });
      cy.get('button')
        .filter(
          (_, el) =>
            el.getAttribute('aria-label')?.startsWith('Delete') ?? false,
        )
        .filter(':visible')
        .first()
        .click();
      cy.get('[role=dialog]').should('contain.text', 'Delete this note?');
      cy.weblate('notes-delete');
      cy.contains('[role=dialog] button', /^Delete note$/).click();
      cy.contains('[role=dialog]', 'Could not delete').should('be.visible');
      cy.weblate('notes-delete-failed');
    });
    it('captures Write, Add a link, leave, storage disclosure and quota refusal', () => {
      visitNotes('/en/dreps/workflow/notes/new', true);
      cy.get('#note-title').should('be.enabled');
      noNotesOverflow();
      cy.weblate('notes-write');
      cy.contains('button', 'Add a link').click();
      cy.get('[role=dialog]').should('be.visible');
      cy.weblate('notes-add-link');
      cy.get('body').type('{esc}');
      cy.get('#note-title').type('A new authored title');
      cy.get('#note-text[contenteditable=true]').type(
        'Original authored text for a draft.',
      );
      cy.get('header a[href="/en"]').first().click();
      cy.get('[role=alertdialog]').should(
        'contain.text',
        'so you can carry on later',
      );
      cy.weblate('notes-leave');
      cy.contains('button', 'Keep writing').click();
      cy.intercept('POST', '**/attachments/add', { statusCode: 429, body: {} });
      cy.get('input[type=file]')
        .last()
        .selectFile(
          {
            contents: Cypress.Buffer.from('GIF89a'),
            fileName: 'chart.gif',
            mimeType: 'image/gif',
          },
          { force: true },
        );
      cy.contains('You have reached the upload limit. Try again later.').should(
        'be.visible',
      );
      cy.weblate('notes-upload-quota');
    });
    it('captures Edit and the share-with-everyone consequence', () => {
      visitNotes('/en/dreps/workflow/notes/7/update', true);
      cy.get('#note-title')
        .should('be.enabled')
        .and('have.value', 'Maoni ya DRep 日本語');
      noNotesOverflow();
      cy.weblate('notes-edit');
      cy.contains('label', 'Everyone —').click();
      cy.get('form').contains('button', 'Save changes').click();
      cy.get('[role=dialog]').should(
        'contain.text',
        'Share this note with everyone?',
      );
      cy.weblate('notes-share-everyone');
    });
    it('captures the storage-aware session-ended dialog', () => {
      visitNotes('/en/dreps/workflow/notes/new', true);
      cy.get('#note-title').should('be.enabled').type('Interrupted draft');
      cy.get('#note-text[contenteditable=true]').type(
        'Original authored text for a draft.',
      );
      cy.get('header a[href="/en"]').first().click();
      cy.get('[role=alertdialog]').should(
        'contain.text',
        'so you can carry on later',
      );
      cy.contains('button', 'Keep writing').click();
      cy.intercept('POST', '**/notes/new', { statusCode: 401, body: {} });
      cy.contains('button', 'Publish note').click();
      cy.contains('h2', 'Your session has ended').should('be.visible');
      cy.weblate('notes-session-ended');
    });
  });
}
