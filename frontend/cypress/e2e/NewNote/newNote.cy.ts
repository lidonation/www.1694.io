import { bech32 } from 'bech32';

const drep = bech32.encode('drep', bech32.toWords(new Uint8Array(28).fill(1)));
const stake = bech32.encode(
  'stake_test',
  bech32.toWords(Uint8Array.from([0xe0, ...Array(28).fill(2)])),
);
const savedNote = {
  id: 7,
  title: 'Saved title',
  tag: ['original'],
  content: 'Previously saved note content.',
  visibility: 'everyone',
  createdAt: '2026-11-20T12:00:00Z',
};

function restoreSession(theme: string, note = savedNote) {
  const api = Cypress.expose('backendUrl');
  cy.intercept('GET', `${api}/auth/oauth/providers*`, []);
  cy.intercept('GET', `${api}/auth/session`, {
    stakeKey: stake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', `${api}/dreps/${stake}/profile-data`, {
    isDrep: true,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: drep,
    walletBalance: '1000000',
  });
  cy.intercept('GET', `${api}/dreps/*/claimed-profiles`, [
    { claimedDRepBech32: drep },
  ]);
  cy.intercept('GET', `${api}/dreps/verify-ownership*`, {
    result: true,
    signatures: [],
  });
  cy.intercept('GET', `${api}/voters/*/delegation`, {});
  cy.intercept('GET', `${api}/dreps/*/voter`, { view: drep });
  cy.intercept('GET', `${api}/misc/stake-addr/*/payment`, []);
  cy.intercept('GET', `${api}/notes/7/single`, note).as('savedNote');
  return (win: Cypress.AUTWindow) => {
    win.cardano = {};
    win.localStorage.setItem(
      '1694.preferences',
      JSON.stringify({ v: 1, theme }),
    );
  };
}

for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`Note submission with a restored session, ${width}px ${theme}`, () => {
      beforeEach(() => cy.viewport(width, 900));

      it('creates a note, preserves its draft on cancelled navigation, and opens the saved note', () => {
        const note = {
          title: 'Sample title',
          tag: ['sample'],
          content: 'This is a new note.',
          visibility: 'everyone',
          stake_addr: stake,
          drep,
        };
        cy.intercept(
          'POST',
          `${Cypress.expose('backendUrl')}/notes/new`,
          (req) => {
            expect(req.headers).not.to.have.property('authorization');
            expect(req.body).to.deep.equal(note);
            req.reply({ noteAdded: 7 });
          },
        ).as('create');
        cy.visit('/en/dreps/workflow/notes/new', {
          onBeforeLoad: restoreSession(theme, { ...savedNote, ...note }),
        });
        cy.get('[data-testid="post-title-input"]')
          .should(($input) => expect($input).not.to.have.attr('readonly'))
          .type(note.title);
        cy.get('header a[href="/en"]').first().click();
        cy.get('[role="alertdialog"]').should(
          'contain.text',
          'Leave without saving?',
        );
        cy.contains('button', 'Keep editing').click();
        cy.get('[data-testid="post-title-input"]')
          .should('have.value', note.title)
          .and('be.focused');
        cy.get('[data-testid="post-tag-input"]').type('sample{enter}');
        cy.get('textarea[name="postText"]').type(note.content);
        cy.get('input[value="everyone"]').check();
        cy.get('[data-testid="post-submit-button"]').click();
        cy.wait('@create');
        cy.location('pathname').should(
          'eq',
          '/en/dreps/workflow/notes/7/update',
        );
        cy.wait('@savedNote');
        cy.get('[role="alertdialog"]').should('not.exist');
        cy.get('[data-testid="post-title-input"]').should(
          'have.value',
          note.title,
        );
      });

      it('updates an independently seeded note and clears the unsaved warning only after success', () => {
        const note = {
          title: 'Updated title',
          tag: savedNote.tag,
          content: 'This is the updated note.',
          visibility: 'myself',
          stake_addr: stake,
          drep,
        };
        cy.intercept(
          'POST',
          `${Cypress.expose('backendUrl')}/notes/7/update`,
          (req) => {
            expect(req.headers).not.to.have.property('authorization');
            expect(req.body).to.deep.equal(note);
            req.reply({ ...savedNote, ...note });
          },
        ).as('update');
        cy.visit('/en/dreps/workflow/notes/7/update', {
          onBeforeLoad: restoreSession(theme),
        });
        cy.wait('@savedNote');
        cy.get('[data-testid="post-title-input"]')
          .should(($input) => expect($input).not.to.have.attr('readonly'))
          .and('have.value', savedNote.title)
          .clear()
          .type(note.title);
        cy.get('textarea[name="postText"]')
          .should('have.value', savedNote.content)
          .clear()
          .type(note.content);
        cy.get('input[value="myself"]').check();
        cy.get('[data-testid="post-submit-button"]').click();
        cy.wait('@update');
        cy.get('[data-testid="post-title-input"]').should(
          'have.value',
          note.title,
        );
        cy.get('header a[href="/en"]').first().click();
        cy.location('pathname').should('eq', '/en');
        cy.get('[role="alertdialog"]').should('not.exist');
      });
    });
  }
}
