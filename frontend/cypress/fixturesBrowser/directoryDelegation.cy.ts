import 'cypress-axe';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubAccountReads,
} from '../support/accountFixtures';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
// The results fade in from 60% opacity; axe must read settled colours.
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
const entries = () =>
  cy
    .get('[data-directory-slot="directory-results"] [data-testid^="drep-id-"]')
    .filter(':visible');
function signedIn(view: string, raw: string | null) {
  stubAccountReads({ isDrep: false, walletBalance: '0' });
  cy.intercept('GET', '**/auth/session', {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/voters/*/delegation', {
    drep_view: view,
    drep_raw: raw,
    // The marked fixture row is a scripted DRep.
    has_script: true,
    tx_hash: null,
  });
  cy.intercept('GET', '**/dreps/*/voter', { drep_name: 'Ada Lovelace' });
}
for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`Your DRep is readable and unique at ${width}px ${theme}`, () => {
      cy.viewport(width, 900);
      signedIn(fixtureDRep, 'ab'.repeat(28));
      cy.visit('/en/dreps/list?s=directory-layout-fixture', {
        onBeforeLoad(win) {
          setThemePreference(win, theme);
        },
      });
      entries()
        .filter('.bg-action-primary\\/10')
        .should('have.length', 1)
        .and(
          'have.attr',
          'data-testid',
          `drep-id-${id}${width < 768 ? '-card' : ''}`,
        );
      entries()
        .find('span.bg-action-primary')
        .filter(':visible')
        .should('have.length', 1)
        .and('have.text', 'Your DRep')
        .then(($badge) => {
          const style = getComputedStyle($badge[0]);
          expect(style.backgroundColor).not.to.equal('rgba(0, 0, 0, 0)');
          expect(style.color).not.to.equal(style.backgroundColor);
        });
      cy.contains('They are not on this page of the list.').should('not.exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
      );
      cy.injectAxe();
      cy.checkA11y('span.bg-action-primary');
      cy.screenshot(`your-drep-${width}-${theme}`);
    });
  }
}
for (const width of [375, 1280]) {
  it(`off-page delegation has a keyboard-reachable stable profile link at ${width}px`, () => {
    cy.viewport(width, 900);
    signedIn(fixtureDRep, 'cd'.repeat(28));
    cy.visit('/en/dreps/list?s=directory-layout-fixture&page=2');
    cy.contains('You delegate to Ada Lovelace').should('be.visible');
    cy.contains('They are not on this page of the list.').should('be.visible');
    cy.injectAxe();
    cy.contains('You delegate to Ada Lovelace')
      .parent()
      .then(($note) => cy.checkA11y($note[0]));
    cy.contains('a', 'Open their profile')
      .should('have.attr', 'href', `/en/dreps/${fixtureDRep}/timeline`)
      .focus()
      .should('have.focus');
    entries().find('span.bg-action-primary').should('not.exist');
  });
}
for (const option of ['drep_always_abstain', 'drep_always_no_confidence']) {
  it(`${option} keeps its accent and adds Your DRep`, () => {
    cy.viewport(375, 900);
    signedIn(option, null);
    cy.visit('/en/dreps/list?s=directory-layout-fixture');
    entries()
      .filter(`[data-testid="drep-id-${option}-card"]`)
      .should('have.class', 'bg-accent/10')
      .and('contain.text', 'Automatic option')
      .and('contain.text', 'Your DRep');
  });
}
