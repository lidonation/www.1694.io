import 'cypress-axe';
import de from '../../messages/de.json';
import en from '../../messages/en.json';
import ja from '../../messages/ja.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import zh from '../../messages/zh.json';
import { fixtureStake } from '../support/accountFixtures';
const root = '[data-global-notes]';
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const titles = Object.fromEntries(
  Object.entries({ en, de, ja, sw, vi, zh }).map(([locale, messages]) => [
    locale,
    messages.globalNotes.title,
  ]),
);
function fixture() {
  cy.request(`${Cypress.expose('globalNotesApi')}/__fixture?mode=public`);
}
function session(owner: boolean) {
  cy.intercept('GET', '**/auth/session', {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', '**/dreps/*/profile-data', {
    isDrep: owner,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: owner ? id : null,
    walletBalance: '1000000',
  });
  cy.intercept(
    'GET',
    '**/dreps/*/claimed-profiles',
    owner ? [{ claimedDRepBech32: id }] : [],
  );
  cy.intercept('GET', '**/dreps/verify-ownership*', {
    result: owner,
    signatures: [],
  });
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
}

describe('Global Notes bounded release checks (#410)', () => {
  beforeEach(fixture);
  for (const [locale, title] of Object.entries(titles)) {
    for (const width of [375, 768, 1280, 1536]) {
      for (const theme of ['light', 'dark']) {
        it(`keeps ${locale} first-page content semantic and in bounds at ${width}px ${theme}`, () => {
          cy.viewport(width, 900);
          cy.visit(`/${locale}/dreps/notes`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.document().its('fonts.status').should('eq', 'loaded');
          cy.get('h1').should('have.length', 1).and('have.text', title);
          cy.get(`${root} article`).should('have.length', 10);
          cy.get(`${root} h2`).should('have.length', 1);
          cy.get(`${root} article h3`).should('have.length', 10);
          cy.get(`${root} [role="status"]`).should('be.visible');
          cy.get(`${root} article a`).each(($link) => {
            expect($link.attr('href')).to.match(
              new RegExp(`^/${locale}/dreps/`),
            );
            expect($link.text().trim()).not.to.equal('');
          });
          cy.get(`${root} header button`).then(($button) => {
            const rect = $button[0].getBoundingClientRect();
            expect(rect.height).to.be.at.least(44);
            expect(rect.width).to.be.at.least(44);
          });
          cy.get(
            'header a[href$="/dreps/notes"], footer a[href$="/dreps/notes"]',
          ).should('not.exist');
          cy.document().then((doc) => {
            expect(doc.documentElement.scrollWidth).to.be.at.most(width);
            for (const card of doc.querySelectorAll(`${root} article`))
              expect(card.scrollWidth).to.be.at.most(card.clientWidth);
          });
          cy.injectAxe();
          cy.checkA11y(root, { includedImpacts: ['critical', 'serious'] });
          cy.screenshot(`release-${locale}-${width}-${theme}`, {
            capture: 'fullPage',
            scale: false,
          });
        });
      }
    }
  }
  for (const key of [
    Cypress.Keyboard.Keys.ENTER,
    Cypress.Keyboard.Keys.SPACE,
  ]) {
    it(`reopens sign-in with native ${key} and returns focus on Escape`, () => {
      cy.intercept('GET', '**/auth/session', { statusCode: 401 }).as(
        'readySession',
      );
      cy.visit('/en/dreps/notes');
      cy.wait('@readySession');
      cy.contains(`${root} button`, 'Sign in').click();
      cy.get('dialog[open], [role="dialog"]').should('be.visible');
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.contains(`${root} button`, 'Sign in').should('have.focus');
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get(`${root} article a`).first().should('have.focus');
      cy.contains(`${root} button`, 'Sign in').focus();
      cy.contains(`${root} button`, 'Sign in').should('have.focus');
      if (key === Cypress.Keyboard.Keys.ENTER) {
        cy.then(async () => {
          // cy.press Enter omits button activation in this runner; keep native input.
          const params = {
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            nativeVirtualKeyCode: 13,
          };
          await Cypress.automation('remote:debugger:protocol', {
            command: 'Input.dispatchKeyEvent',
            params: {
              ...params,
              type: 'keyDown',
              text: '\r',
              unmodifiedText: '\r',
            },
          });
          await Cypress.automation('remote:debugger:protocol', {
            command: 'Input.dispatchKeyEvent',
            params: { ...params, type: 'keyUp' },
          });
        });
      } else cy.press(key);
      cy.get('dialog[open], [role="dialog"]').should('be.visible');
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('dialog[open], [role="dialog"]').should('not.exist');
      cy.contains(`${root} button`, 'Sign in').should('have.focus');
    });
  }
  for (const role of ['non-delegator', 'delegator', 'owner'] as const) {
    it(`renders ${role} first-page audience and owner action from a fixture session`, () => {
      session(role === 'owner');
      cy.intercept('GET', '**/notes/all?page=1', (req) => {
        req.continue((res) => {
          res.body.notes[0].title = `${role} visible fixture`;
          res.body.notes[0].sharing = {
            owner: 'myself',
            delegator: 'delegators',
            'non-delegator': 'everyone',
          }[role];
        });
      }).as('signedRead');
      cy.visit('/en/dreps/notes');
      cy.wait('@signedRead');
      cy.contains(root, `${role} visible fixture`).should('be.visible');
      cy.contains(`${root} button`, 'Sign in').should('not.exist');
      cy.get(`${root} a[href*="workflow/notes/new"]`).should(
        role === 'owner' ? 'be.visible' : 'not.exist',
      );
      if (role === 'owner') cy.contains(root, 'Only you').should('be.visible');
      if (role === 'delegator')
        cy.contains(root, 'Delegators only').should('be.visible');
    });
  }
  it('does not invent a total while a signed-in first page is pending', () => {
    session(false);
    cy.intercept('GET', '**/notes/all?page=1', (req) => {
      req.continue((res) => {
        res.setDelay(1500);
      });
    }).as('slowRead');
    cy.visit('/en/dreps/notes');
    cy.contains(root, 'Loading notes').should('be.visible');
    cy.get(root).should('not.contain.text', 'Showing');
    cy.wait('@slowRead');
    cy.contains(root, 'Showing 10 of 20').should('be.visible');
  });
  it('reflows long first-page content in a 320 CSS-pixel viewport', () => {
    cy.viewport(320, 900);
    cy.visit('/en/dreps/notes');
    cy.get(`${root} article`).should('have.length', 10);
    cy.document().then((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(320);
    });
    cy.screenshot('release-reflow-320', { capture: 'fullPage', scale: false });
  });
});
