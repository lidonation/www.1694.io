import 'cypress-axe';
import { blake2bHex } from 'blakejs';
import {
  setThemePreference,
  stubDRepSession,
} from '../support/accountFixtures';
import { votesPage, votesRow } from '../../src/tests/fixtures/votes';
import { PROFILE_LIMITS } from '../../src/tests/fixtures/profileLimits';
import { markdownView } from '../support/markdownEditor';
const api = () => Cypress.expose('backendUrl');
// Dialogs fade in; axe must read settled colours, not a blend.
function motion(value: string) {
  cy.wrap(
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-reduced-motion', value }] },
    }),
  );
}
beforeEach(() => motion('reduce'));
afterEach(() => motion('no-preference'));
const id = () => Cypress.expose('votesId');
function open(theme = 'light', write = true) {
  const action = { ...votesRow(3), rationale: null };
  cy.intercept('GET', `${api()}/**`, []);
  stubDRepSession();
  cy.intercept('GET', `${api()}/dreps/*/voter`, { drep_id: 7 });
  cy.intercept('GET', `${api()}/notes/drep/7*`, {
    notes: [
      {
        id: 1,
        title: 'Private budget note',
        createdAt: '2026-11-30T12:00:00Z',
        sharing: 'myself',
      },
    ],
    nextCursor: null,
  });
  cy.intercept('GET', `${api()}/notes/1/single*`, {
    id: 1,
    title: 'Private budget note',
    content:
      '<h2>Budget</h2><p><strong>Because</strong> it matters</p><img src="private.png">',
    visibility: 'myself',
  });
  cy.intercept('GET', `${api()}/dreps/*/profile-data`, {
    isDrep: true,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: id(),
    walletBalance: '1000000',
  });
  cy.intercept('GET', `${api()}/dreps/*/claimed-profiles`, [
    { claimedDRepBech32: id() },
  ]);
  cy.intercept('GET', `${api()}/dreps/*/gov-actions-votes*`, {
    ...votesPage(),
    data: [action],
  }).as('votePage');
  cy.intercept('GET', `${api()}/dreps/*/gov-actions-votes/locate*`, {
    found: true,
    page: { ...votesPage(), data: [action] },
  });
  cy.intercept('GET', `${api()}/dreps/metadata/limits`, PROFILE_LIMITS);
  cy.intercept('GET', `${api()}/dreps/*/delegators*`, {
    data: [],
    totalItems: 0,
  });
  cy.visit(`/en/dreps/${id()}/votes`, {
    onBeforeLoad(win) {
      win.localStorage.clear();
      setThemePreference(win, theme);
    },
  });
  // The owner check and vote page load after the first paint.
  cy.contains('button', 'Add rationale', { timeout: 15000 }).click();
  if (write) cy.contains('button', 'Write text').click();
}
const text =
  '## Explanation\n\n' +
  'Long explanation for this public vote. '.repeat(60) +
  'x'.repeat(700);
function geometry() {
  cy.get('[role=dialog]').then(($dialog) => {
    const el = $dialog[0];
    const r = el.getBoundingClientRect();
    expect(r.left).to.be.at.least(0);
    expect(r.right).to.be.at.most(el.ownerDocument.defaultView!.innerWidth);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    for (const button of el.querySelectorAll('button'))
      expect(button.getBoundingClientRect().height).to.be.at.least(44);
    const footer = el.lastElementChild!;
    const f = footer.getBoundingClientRect();
    expect(f.bottom).to.be.at.most(el.ownerDocument.defaultView!.innerHeight);
    expect(f.top).to.be.at.least(0);
  });
}
const capture = Cypress.expose('weblateCapture') === true;
for (const width of capture ? [375, 1280] : [320, 390, 1280])
  for (const theme of capture ? ['light'] : ['light', 'dark']) {
    it(`Write/Review keeps long source, pinned actions and project serif at ${width} ${theme}`, () => {
      cy.viewport(width, 640);
      open(theme);
      cy.get('[data-rationale-stage=write]').should('be.visible');
      if (capture) cy.weblate('rationale-write');
      markdownView('[role=dialog]').type(text, {
        delay: 0,
        parseSpecialCharSequences: false,
      });
      cy.contains('button', 'Review').click();
      cy.contains('A rationale is public and cannot be withdrawn').should(
        'exist',
      );
      cy.get('[role=dialog]')
        .children()
        .eq(1)
        .should(($body) => expect($body[0].scrollTop).to.equal(0));
      geometry();
      cy.get('[role=dialog] h2')
        .should('have.css', 'font-family')
        .and('match', /Source[_ ]Serif[_ ]4/);
      cy.contains('button', 'Publish with my vote').should('be.visible');
      if (capture) cy.weblate('rationale-review');
      else
        cy.screenshot(`rationale-review-${width}-${theme}`, {
          capture: 'viewport',
        });
      cy.injectAxe();
      cy.checkA11y('[role=dialog]', {});
      cy.get('[role=dialog] button').first().click();
      cy.contains('button', 'Keep writing').should('be.visible');
      if (capture) cy.weblate('rationale-discard');
      cy.contains('button', 'Keep writing').click();
      cy.contains('button', 'Edit text').click();
      markdownView('[role=dialog]').should('have.value', text);
    });
  }
it('reveals the focused heading after a rationale step change at high zoom', () => {
  cy.viewport(360, 204);
  open();
  markdownView('[role=dialog]').type(text, {
    delay: 0,
    parseSpecialCharSequences: false,
  });
  cy.contains('button', 'Review').click();
  cy.get('[data-rationale-stage=review]').should('exist');
  cy.get('[role=dialog]').should(($dialog) => {
    expect($dialog[0].scrollTop).to.equal(0);
  });
  cy.get('[role=dialog] h2')
    .should('be.focused')
    .should(($heading) => {
      const rect = $heading[0].getBoundingClientRect();
      expect(rect.top).to.be.at.least(0);
      expect(rect.bottom).to.be.at.most(204);
    });
  cy.contains('button', 'Edit text').click();
  cy.get('[role=dialog]').should(($dialog) => {
    expect($dialog[0].scrollTop).to.equal(0);
  });
  cy.get('[role=dialog] h2').should('be.focused');
  markdownView('[role=dialog]').should('have.value', text);
});

it('self-hosting downloads exact CIP-100 bytes and validates the same hash', () => {
  cy.viewport(390, 640);
  open();
  markdownView('[role=dialog]').type('My **unchanged** reason');
  cy.contains('button', 'Review').click();
  cy.contains('button', 'Publish with my vote').click();
  cy.contains('label', 'Use my own URL').click();
  let download: Blob;
  cy.window().then((win) => {
    const make = win.URL.createObjectURL.bind(win.URL);
    cy.stub(win.URL, 'createObjectURL').callsFake((blob: Blob) => {
      download = blob;
      return make(blob);
    });
    cy.stub(win.HTMLAnchorElement.prototype, 'click');
  });
  cy.contains('button', 'Prepare metadata file').click();
  cy.contains('button', 'Download metadata').should('not.be.disabled').click();
  cy.then(async () => {
    const bytes = await download.text();
    expect(JSON.parse(bytes).body.comment).to.equal('My **unchanged** reason');
    cy.contains('dt', 'BLAKE2b-256 file hash')
      .next('dd')
      .should('have.text', blake2bHex(bytes, undefined, 32));
  });
  cy.intercept('POST', `${api()}/dreps/metadata/validate`, { valid: true }).as(
    'check',
  );
  cy.get('input[type=url]').type('https://public.test/rationale.jsonld');
  cy.contains('button', 'Check URL').click();
  cy.wait('@check')
    .its('request.body')
    .should('include', { url: 'https://public.test/rationale.jsonld' });
  cy.contains('button', 'Continue to signing').should('not.be.disabled');
  geometry();
});

for (const width of [375, 1280])
  for (const theme of ['light', 'dark']) {
    it(`copies an only-you note with acknowledged Review at ${width} ${theme}`, () => {
      cy.viewport(width, 640);
      open(theme, false);
      cy.contains('button', 'Use one of your notes')
        .should('not.be.disabled')
        .click();
      cy.get('[role=radio]').should('have.attr', 'aria-checked', 'false');
      cy.contains('button', 'Continue')
        .should('be.disabled')
        .and('have.attr', 'aria-describedby');
      cy.get('[role=radio]').first().focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('[role=radio]').should('have.attr', 'aria-checked', 'true');
      cy.contains('button', 'Continue').click();
      cy.contains('from your note “Private budget note”').should('be.visible');
      cy.get('blockquote')
        .contains('Because')
        .should('have.prop', 'tagName', 'STRONG');
      cy.contains(
        'Only you can see this note. As a rationale, its text becomes public.',
      ).should('exist');
      cy.contains('button', 'Publish with my vote')
        .should('be.disabled')
        .and('have.attr', 'aria-describedby');
      cy.get('[role=checkbox]').focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.contains('button', 'Publish with my vote').should('not.be.disabled');
      geometry();
      cy.injectAxe();
      cy.checkA11y('[role=dialog]', {});
      cy.screenshot(`note-rationale-${width}-${theme}`, {
        capture: 'viewport',
      });
      cy.contains('button', 'Edit text').click();
      markdownView('[role=dialog]').should(
        'have.value',
        '## Budget\n\n**Because** it matters',
      );
      cy.contains('button', 'Review').click();
      cy.get('[role=checkbox]').should('have.attr', 'aria-checked', 'true');
    });
  }
