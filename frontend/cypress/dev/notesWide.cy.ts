import 'cypress-axe';
import {
  fixtureStake,
  fixtureDRep,
  setThemePreference,
} from '../support/accountFixtures';
import { notesPage } from '../../src/tests/fixtures/profileNotes';

function visit(mode = 'list', theme = 'light', extra = '') {
  cy.intercept('GET', '**/auth/session', {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', '**/dreps/*/profile-data', {
    isDrep: true,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: fixtureDRep,
    walletBalance: '1000000',
  });
  cy.intercept('GET', '**/dreps/*/claimed-profiles', []);
  cy.intercept('GET', '**/dreps/verify-ownership*', {
    result: false,
    signatures: [],
  });
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
  cy.intercept('GET', '**/dreps/*/voter', {
    view: fixtureDRep,
    drep_id: 7,
    drep_name: 'Ada Lovelace',
  });
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 594 });
  cy.intercept('GET', '**/misc/epochs/first', {
    no: 0,
    start_time: 1506203091,
  });
  cy.intercept('GET', '**/reactions/8/note', []);
  cy.intercept('GET', '**/comments/8/note*', {
    comments: [],
    total: 0,
    nextOffset: null,
  });
  cy.visit(`/en/dev/wide-notes?mode=${mode}${extra}`, {
    onBeforeLoad(win) {
      setThemePreference(win, theme);
    },
  });
  cy.get('[data-wide-fixture]').should('be.visible');
}
function noOverflow(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
}
function near(actual: number, expected: number) {
  expect(actual).to.be.closeTo(expected, 1);
}

for (const theme of ['light', 'dark']) {
  it(`lays out ordered unequal cards and odd pages, then appends stable whole rows — ${theme}`, () => {
    cy.viewport(1536, 900);
    const first = notesPage(21, 10, '12', 21);
    first.notes[0].title = 'A long governance title '.repeat(20);
    first.notes[0].tags = Array.from(
      { length: 6 },
      (_, index) => `governance-${index}`,
    );
    cy.intercept('GET', '**/notes/drep/7*', (req) => {
      if (req.query.cursor)
        req.reply({ delay: 500, body: notesPage(11, 10, '2', 21) });
      else req.reply(first);
    });
    visit('list', theme);
    cy.get('article[id^=note-card-]')
      .should('have.length', 10)
      .then((cards) => {
        const a = cards[0].getBoundingClientRect();
        const b = cards[1].getBoundingClientRect();
        const c = cards[2].getBoundingClientRect();
        const cardWidth =
          (cards[0].ownerDocument.documentElement.clientWidth -
            96 -
            48 -
            300 -
            24) /
          2;
        near(a.width, cardWidth);
        near(b.width, cardWidth);
        near(b.left - a.right, 24);
        near(a.top, b.top);
        near(a.height, b.height);
        near(c.top - a.bottom, 24);
        near(a.left, 48);
        near(
          cards[0].lastElementChild!.getBoundingClientRect().bottom,
          cards[1].lastElementChild!.getBoundingClientRect().bottom,
        );
      });
    cy.get('article[id^=note-card-]').then((cards) => {
      expect([...cards].map((card) => card.id)).to.deep.equal(
        first.notes.map((note) => `note-card-${note.id}`),
      );
    });
    cy.get('article[id^=note-card-] a').then((links) => {
      cy.wrap(links[0]).focus();
      for (let index = 1; index < links.length; index++) {
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().should(
          'have.attr',
          'href',
          links[index].getAttribute('href'),
        );
        cy.focused().should(($focused) =>
          expect($focused[0]).to.equal(links[index]),
        );
      }
    });
    cy.get('[data-wide-fixture] aside').should((el) =>
      near(el[0].getBoundingClientRect().width, 300),
    );
    cy.get('article[id^=note-card-]')
      .first()
      .then((firstCard) => {
        const offset =
          firstCard[0].getBoundingClientRect().top +
          firstCard[0].ownerDocument.defaultView!.scrollY;
        cy.contains('a', 'Show older notes').click();
        cy.get('[data-note-placeholder]:visible').should('have.length', 6);
        cy.get('article[id^=note-card-]')
          .should('have.length', 20)
          .first()
          .then((card) => {
            near(
              card[0].getBoundingClientRect().top +
                card[0].ownerDocument.defaultView!.scrollY,
              offset,
            );
          });
      });
    cy.scrollTo(0, 1000);
    cy.get('[data-wide-fixture] aside').should((el) =>
      near(el[0].getBoundingClientRect().top, 24),
    );
    cy.screenshot(`wide-notes-sticky-${theme}`, { capture: 'viewport' });
    cy.scrollTo(0, 0);
    cy.screenshot(`wide-notes-cards-${theme}`, { capture: 'viewport' });
    noOverflow(1536);
    cy.intercept('GET', '**/notes/drep/7*', (req) => {
      req.reply(
        req.query.cursor
          ? notesPage(1, 1, null, 11)
          : notesPage(11, 10, '1', 11),
      );
    });
    visit('list', theme);
    cy.get('article[id^=note-card-]').should('have.length', 10);
    cy.contains('a', 'Show older notes').click();
    cy.get('article[id^=note-card-]')
      .should('have.length', 11)
      .then((cards) => {
        const firstCard = cards[0].getBoundingClientRect();
        const tenth = cards[9].getBoundingClientRect();
        const last = cards[10].getBoundingClientRect();
        near(last.left, firstCard.left);
        near(last.width, firstCard.width);
        near(last.top - tenth.bottom, 24);
      });
  });

  it(`uses six wide loading cards, one empty/error panel and preserves narrower list layout — ${theme}`, () => {
    cy.viewport(1536, 900);
    let release: () => void;
    const response = new Promise<void>((resolve) => {
      release = resolve;
    });
    cy.intercept('GET', '**/notes/drep/7*', (req) =>
      response.then(() => req.reply(notesPage(1, 0, null, 0))),
    );
    visit('list', theme);
    cy.get('[data-note-placeholder]:visible')
      .should('have.length', 6)
      .then(() => release());
    cy.contains('No notes yet')
      .should('be.visible')
      .parent()
      .should((el) =>
        expect(el[0].getBoundingClientRect().width).to.be.at.most(720),
      );
    cy.intercept('GET', '**/notes/drep/7*', { statusCode: 503, body: {} });
    visit('list', theme);
    cy.contains('We could not load the notes')
      .should('be.visible')
      .parent()
      .should((el) =>
        expect(el[0].getBoundingClientRect().width).to.be.at.most(720),
      );
    cy.intercept('GET', '**/notes/drep/7*', notesPage(2, 2, null, 2));
    for (const width of [1535, 1280, 768, 375]) {
      cy.viewport(width, 900);
      visit('list', theme);
      cy.get('article[id^=note-card-]')
        .should('have.length', 2)
        .then((cards) => {
          const a = cards[0].getBoundingClientRect(),
            b = cards[1].getBoundingClientRect();
          near(a.left, b.left);
          expect(b.top).to.be.greaterThan(a.bottom);
        });
      noOverflow(width);
    }
  });

  it(`keeps note reading measure, source order and conversation beside it only at wide — ${theme}`, () => {
    for (const width of [1536, 1920, 1535, 1280, 768, 375]) {
      cy.viewport(width, 900);
      visit('note', theme);
      cy.get('[data-note-conversation]')
        .should('contain.text', 'Responses')
        .then((conversation) => {
          const doc = conversation[0].ownerDocument;
          const article = doc.querySelector('[data-wide-fixture] article')!;
          const aside = doc.querySelector('[data-wide-fixture] aside')!;
          expect(
            article.compareDocumentPosition(aside) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).to.be.greaterThan(0);
          expect(
            aside.compareDocumentPosition(conversation[0]) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).to.be.greaterThan(0);
          const text = article.getBoundingClientRect(),
            pane = conversation[0].getBoundingClientRect();
          expect(text.width).to.be.at.most(720);
          if (width >= 1536) {
            near(text.width, 720);
            near(pane.width, 560);
            near(pane.left, aside.getBoundingClientRect().left);
            expect(pane.left).to.be.greaterThan(text.right);
          } else expect(pane.top).to.be.greaterThan(text.bottom);
        });
      noOverflow(width);
      if (width === 1536) {
        cy.get('[data-wide-fixture] article a').last().focus();
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().closest('[data-note-conversation]').should('exist');
        cy.get('[data-wide-fixture]').screenshot(`wide-note-${theme}`);
      }
    }
    cy.viewport(1536, 900);
    visit('note', theme, '&private');
    cy.get('[data-note-conversation]')
      .should('contain.text', 'there are no reactions or responses')
      .find('button')
      .should('not.exist');
  });

  it(`keeps one text input and safe live preview through resize for Write and Edit — ${theme}`, () => {
    for (const mode of ['editor', 'edit']) {
      cy.viewport(1536, 900);
      visit(mode, theme);
      cy.get('#note-text').should('be.enabled');
      cy.get('[role=tablist]').should('not.exist');
      cy.contains('button', 'Add a link').click();
      cy.get('[role=dialog]').should((dialog) => {
        const box = dialog[0].getBoundingClientRect();
        near(box.width, 520);
        near(
          box.left + box.width / 2,
          dialog[0].ownerDocument.body.getBoundingClientRect().width / 2,
        );
      });
      cy.get('[role=dialog]').contains('button', 'Cancel').click();
      cy.contains('button', 'Add a link').should('be.focused');
      cy.get('#note-text').clear();
      if (mode === 'editor')
        cy.get('#note-wide-preview')
          .parent()
          .should('contain.text', 'Nothing to preview yet.');
      cy.get('#note-text')
        .clear()
        .type('A useful note body\n<script>alert(1)</script>', {
          parseSpecialCharSequences: false,
        });
      cy.get('#note-wide-preview')
        .parent()
        .should('contain.text', '<script>alert(1)</script>')
        .find('script')
        .should('not.exist');
      cy.get('#note-text')
        .should('have.length', 1)
        .then((input) =>
          near(input[0].closest('form')!.getBoundingClientRect().width, 720),
        );
      cy.get('#note-wide-preview')
        .parent()
        .should((pane) => near(pane[0].getBoundingClientRect().width, 560));
      cy.injectAxe();
      cy.checkA11y('[data-wide-fixture]', {
        includedImpacts: ['critical', 'serious'],
      });
      cy.get('[data-wide-fixture]').screenshot(`wide-${mode}-${theme}`);
      for (const width of [1535, 1280, 768, 375]) {
        cy.viewport(width, 900);
        cy.contains('[role=tab]', 'Preview').click();
        cy.get('[data-user-content]').should(
          'contain.text',
          'A useful note body',
        );
        cy.contains('[role=tab]', 'Write').click();
        cy.get('#note-text').should(
          'have.value',
          'A useful note body\n<script>alert(1)</script>',
        );
        noOverflow(width);
      }
      cy.viewport(1536, 900);
      cy.get('[role=tablist]').should('not.exist');
      cy.get('#note-text').should(
        'have.value',
        'A useful note body\n<script>alert(1)</script>',
      );
    }
  });
}
