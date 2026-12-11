import messages from '../../../messages/en.json';
const likeLabel = messages.noteResponses.reactionLabel
  .replace('{kind}', messages.noteResponses.like)
  .replace('{count}', '0');
const row = {
  id: 11,
  parentId: 8,
  parentEntity: 'note',
  voter: 'stake_reader',
  content: '**A useful response**',
  createdAt: '2026-11-20T00:00:00.000Z',
  uploads: [],
  reactions: [],
  comments: [],
  identity: { isAuthor: false, claimedProfile: null },
};
const responseBox = '[data-response-fixture] textarea';
const image = {
  id: 42,
  publicId: '2eb039fd-bef9-4ca4-8229-34fb621ce3d2',
  name: 'chart.png',
  url: '/attachments/files/2eb039fd-bef9-4ca4-8229-34fb621ce3d2',
  mediaType: 'image/png',
  sizeBytes: 184,
};
const imageFixture = 'response-image.png';
function setup() {
  cy.intercept('GET', '**/reactions/8/note', []).as('reactions');
  cy.intercept('GET', '**/comments/8/note?*', {
    comments: [row],
    total: 1,
    nextOffset: null,
  }).as('responses');
  cy.visit('/en/dev/note-responses');
  cy.wait(['@responses', '@reactions']);
  cy.get('[data-response-fixture] textarea').should('be.visible');
}
describe('Note responses', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/epochs/latest/parameters', { epoch: 594 });
    cy.intercept('GET', '**/misc/epochs/first', {
      no: 0,
      start_time: 1506203091,
    });
    cy.intercept('GET', '**/auth/session', {
      stakeKey: 'stake_reader',
      loginMethod: 'hot_wallet',
      expiresAt: '2030-01-01T00:00:00.000Z',
    });
    cy.intercept('POST', '**/auth/logout', {});
  });
  it('preview, failed send, retry, 413 recovery, keyboard confirmation and descendant removal', () => {
    setup();
    cy.intercept('POST', '**/comments/8/note/add', {
      statusCode: 500,
      body: {},
    }).as('send');
    cy.get('[data-response-fixture] textarea').type(
      '# Heading\n### Next\n\n- one\n  - two\n\n**A draft**',
      { parseSpecialCharSequences: false },
    );
    cy.contains('button', 'Preview').click();
    cy.get('[data-response-fixture] h4').should('have.text', 'Heading');
    cy.get('[data-response-fixture] h5').should('have.text', 'Next');
    cy.get('[data-response-fixture] ul > li > ul').should('exist');
    cy.contains('button', 'Edit').click();
    cy.get('textarea').should('contain.value', 'A draft');
    cy.contains('button', 'Send response').click();
    cy.wait('@send').its('request.body').should('deep.equal', {
      comment: '# Heading\n### Next\n\n- one\n  - two\n\n**A draft**',
    });
    cy.contains('Your response was not sent.').should('be.visible');
    cy.get('textarea').should('contain.value', 'A draft');
    cy.intercept('POST', '**/comments/8/note/add', {
      statusCode: 413,
      body: {},
    }).as('tooLong');
    cy.contains('button', 'Try again').click();
    cy.wait('@tooLong');
    cy.contains('This response is too long to send.').should('be.visible');
    cy.get('textarea').should('contain.value', 'A draft');
    cy.intercept('POST', '**/comments/8/note/add', {
      statusCode: 200,
      body: { id: 12 },
    }).as('retry');
    cy.contains('button', 'Try again').click();
    cy.wait('@retry');
    cy.get('textarea').should('have.value', '');
    cy.contains('button', 'Remove').click();
    cy.get('[role=dialog]').within(() => {
      cy.contains('A useful response').should('be.visible');
      cy.get('strong').should('not.exist');
      cy.contains('button', 'Cancel')
        .should('have.focus')
        .then(() => cy.press(Cypress.Keyboard.Keys.TAB));
      cy.contains('button', 'Remove response').should('have.focus');
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.contains('button', 'Cancel').should('have.focus');
      cy.contains('button', 'Cancel').click();
    });
    cy.contains('button', 'Remove').should('have.focus').click();
    cy.intercept('POST', '**/comments/8/note/remove', {
      body: { removed: 11 },
    }).as('remove');
    cy.intercept('GET', '**/comments/8/note?*', {
      comments: [],
      total: 0,
      nextOffset: null,
    });
    cy.contains('button', 'Remove response').click();
    cy.wait('@remove').its('request.body').should('deep.equal', { id: 11 });
    cy.contains('Nobody has responded yet.').should('be.visible');
    cy.get('[data-response-fixture] h2')
      .contains('Responses (0)')
      .should('have.focus');
  });
  it('retries an image without losing the draft and shows it in Preview and the sent response', () => {
    setup();
    const draft = 'A chart: ';
    cy.intercept('POST', '**/attachments/responses/8', {
      statusCode: 503,
      body: {},
    }).as('imageFailure');
    cy.get(responseBox).type(draft);
    const picker = '[data-response-fixture] input[type=file]';
    cy.contains('button', 'Preview').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.contains('button', 'Add an image').should('have.focus');
    cy.get(picker).selectFile(
      {
        contents: `cypress/fixtures/${imageFixture}`,
        fileName: image.name,
        mimeType: image.mediaType,
      },
      { force: true },
    );
    cy.wait('@imageFailure');
    cy.contains(
      'The image could not be uploaded. Your text is still in the box.',
    ).should('be.visible');
    cy.get(responseBox).should('have.value', draft);
    cy.intercept('POST', '**/attachments/responses/8', {
      statusCode: 201,
      body: image,
    }).as('imageRetry');
    cy.intercept({ method: 'GET', pathname: image.url }, (request) => {
      request.reply({
        headers: {
          'content-type': image.mediaType,
          'access-control-allow-origin': String(request.headers.origin),
          'access-control-allow-credentials': 'true',
        },
        fixture: `${imageFixture},null`,
      });
    }).as('imageBytes');
    cy.contains('button', 'Try again').click();
    cy.wait('@imageRetry');
    cy.get(responseBox)
      .should('have.focus')
      .and('have.value', `${draft}![](${image.url})`);
    cy.focused().type('Chart showing growth');
    cy.contains('button', 'Preview').click();
    cy.wait('@imageBytes');
    cy.get<HTMLImageElement>('img[alt="Chart showing growth"]')
      .should('be.visible')
      .and(($image) => expect($image[0].naturalWidth).to.equal(72));
    const comment = `${draft}![Chart showing growth](${image.url})`;
    cy.intercept('POST', '**/comments/8/note/add', { body: { id: 12 } }).as(
      'sendImage',
    );
    cy.intercept('GET', '**/comments/8/note?*', {
      comments: [{ ...row, content: comment, uploads: [image] }],
      total: 1,
      nextOffset: null,
    });
    cy.contains('button', 'Send response').click();
    cy.wait('@sendImage').its('request.body').should('deep.equal', { comment });
    cy.get<HTMLImageElement>('article img[alt="Chart showing growth"]')
      .should('be.visible')
      .and(($image) => expect($image[0].naturalWidth).to.equal(72));
  });
  for (const gesture of ['paste', 'drop'] as const) {
    it(`uploads an image on ${gesture} without a file picker`, () => {
      setup();
      cy.intercept('POST', '**/attachments/responses/8', {
        statusCode: 201,
        body: image,
      }).as('uploadGesture');
      cy.fixture(imageFixture, null).then((png: Uint8Array) =>
        cy
          .get<HTMLTextAreaElement>(responseBox)
          .focus()
          .then(([$box]) => {
            const win = $box.ownerDocument.defaultView as Window &
              typeof globalThis;
            const transfer = new win.DataTransfer();
            transfer.items.add(
              new win.File([new Uint8Array(png)], image.name, {
                type: image.mediaType,
              }),
            );
            const event =
              gesture === 'paste'
                ? new win.ClipboardEvent('paste', {
                    bubbles: true,
                    cancelable: true,
                    clipboardData: transfer,
                  })
                : new win.DragEvent('drop', {
                    bubbles: true,
                    cancelable: true,
                    dataTransfer: transfer,
                  });
            $box.dispatchEvent(event);
          }),
      );
      cy.wait('@uploadGesture');
      cy.get(responseBox).should('have.value', `![](${image.url})`);
    });
  }
  it('reaction rollback and response failure do not replace the note', () => {
    cy.intercept('GET', '**/comments/8/note?*', { statusCode: 503, body: {} });
    cy.intercept('GET', '**/reactions/8/note', []);
    cy.visit('/en/dev/note-responses');
    cy.contains('We could not load the responses.').should('be.visible');
    cy.contains('This note remains complete').should('be.visible');
    cy.intercept('POST', '**/reactions/add', { statusCode: 500, body: {} }).as(
      'reaction',
    );
    cy.get(`button[aria-label=${JSON.stringify(likeLabel)}]`).click();
    cy.wait('@reaction').its('request.body').should('deep.equal', {
      parentId: 8,
      parentEntity: 'note',
      type: 'like',
    });
    cy.get(`button[aria-label=${JSON.stringify(likeLabel)}]`).should(
      'have.attr',
      'aria-pressed',
      'false',
    );
    cy.contains('Your reaction was not saved.').should('be.visible');
  });
  it('reflows in light and dark at 375, 768, 1280 and 1536px', () => {
    setup();
    for (const width of [375, 768, 1280, 1536])
      for (const theme of ['light', 'dark']) {
        cy.viewport(width, 1000);
        cy.document().then((doc) =>
          doc.documentElement.setAttribute('data-theme', theme),
        );
        cy.get('[data-response-fixture]').then(($root) => {
          expect($root[0].scrollWidth).to.be.at.most($root[0].clientWidth);
          const heading = $root
            .find('h2')
            .filter((_, h) => h.textContent!.includes('Responses'))[0];
          expect(getComputedStyle(heading).fontSize).to.equal(
            width < 768 ? '20px' : '22px',
          );
        });
        cy.get('[data-response-fixture] button').each(($button) =>
          expect($button[0].getBoundingClientRect().right).to.be.at.most(width),
        );
        cy.get('[data-response-fixture]').screenshot(
          `responses-${width}-${theme}`,
        );
      }
  });
});
