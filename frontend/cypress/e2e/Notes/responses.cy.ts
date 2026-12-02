export {};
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
  it('reaction rollback and response failure do not replace the note', () => {
    cy.intercept('GET', '**/comments/8/note?*', { statusCode: 503, body: {} });
    cy.intercept('GET', '**/reactions/8/note', []);
    cy.visit('/en/dev/note-responses');
    cy.contains('We could not load the responses.').should('be.visible');
    cy.contains('This note remains complete').should('be.visible');
    cy.intercept('POST', '**/reactions/add', { statusCode: 500, body: {} }).as(
      'reaction',
    );
    cy.get('button[aria-label="Like, 0"]').click();
    cy.wait('@reaction').its('request.body').should('deep.equal', {
      parentId: 8,
      parentEntity: 'note',
      type: 'like',
    });
    cy.get('button[aria-label="Like, 0"]').should(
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
