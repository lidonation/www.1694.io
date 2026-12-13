import 'cypress-axe';
import sw from '../../../messages/sw.json';

function openWallet() {
  cy.get('[data-wallet-trigger]:visible').should('have.length', 1).click();
  cy.contains('[role=menuitem]', 'Preferences').click();
  cy.get('[role=dialog]').should('contain', 'Preferences');
}
function choose(group: string, value: string) {
  cy.get(`[role=radiogroup][aria-labelledby]`)
    .filter((_index, element) => {
      const label = element.ownerDocument.getElementById(
        element.getAttribute('aria-labelledby')!,
      );
      return label?.textContent === group;
    })
    .contains('[role=radio]', new RegExp(`^${value}$`))
    .click()
    .should('have.attr', 'aria-checked', 'true')
    .and('be.focused');
}
for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`Preferences saves, resets and undoes at ${width}px in ${theme}`, () => {
      cy.viewport(width, 900);
      cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
      cy.visit('/en?search=ada#votes', {
        onBeforeLoad(win) {
          win.localStorage.clear();
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      openWallet();
      cy.get('[role=dialog]').should(($dialog) => {
        const rect = $dialog[0].getBoundingClientRect();
        expect(rect.width).to.equal(width < 768 ? width - 32 : 560);
        expect(rect.top).to.be.at.least(11);
        expect(rect.bottom).to.be.at.most(889);
        expect($dialog[0].scrollWidth).to.equal($dialog[0].clientWidth);
      });
      cy.get('[role=dialog] [role=radiogroup]').should('have.length', 6);
      cy.get('[role=dialog] [role=combobox]').should('have.length', 1);
      cy.get('footer').should('not.contain', 'Preferences');
      cy.injectAxe();
      cy.checkA11y('[role=dialog]');
      cy.screenshot(`preferences-${width}-${theme}`, {
        capture: 'viewport',
        disableTimersAndAnimations: false,
      });
      choose('Governance action view', 'AdaStat');
      cy.get('[role=dialog] [role=status]').should(
        'have.text',
        'Saved on this device',
      );
      cy.window().then((win) => {
        const saved = JSON.parse(win.localStorage.getItem('1694.preferences')!);
        expect(saved.governanceActionView).to.equal('adastat');
        expect(saved.explorer).to.be.undefined;
      });
      cy.contains('[role=dialog] button', 'Reset to defaults').click();
      cy.get('[role=dialog] [role=status]').should(
        'have.text',
        'Reset to defaults · saved on this device',
      );
      cy.window()
        .its('localStorage')
        .invoke('getItem', '1694.preferences')
        .should('be.null');
      cy.contains('[role=dialog] button', 'Undo').click();
      cy.window().then((win) =>
        expect(
          JSON.parse(win.localStorage.getItem('1694.preferences')!)
            .governanceActionView,
        ).to.equal('adastat'),
      );
      cy.contains('[role=dialog] button', 'Done').click();
      cy.get('[role=dialog]').should('not.exist');
      cy.get('[data-preferences-entry]').should('be.focused');
      cy.location('pathname').should('equal', '/en');
      cy.location('search').should('equal', '?search=ada');
      cy.location('hash').should('equal', '#votes');
      cy.reload();
      openWallet();
      cy.contains('[role=radio][aria-checked=true]', 'AdaStat').should(
        'have.length',
        1,
      );
      cy.get('[role=dialog]').type('{esc}');
    });
  }
}

it('mobile entry nests and returns focus; radio arrows and Tab stay inside Preferences', () => {
  cy.viewport(375, 900);
  cy.visit('/en');
  cy.get('[data-mobile-menu-trigger]').click();
  cy.contains(
    '.mobile-menu-dialog [data-preferences-entry]',
    'Preferences',
  ).click();
  cy.get('[role=dialog]')
    .filter(':contains("Preferences")')
    .last()
    .as('preferences');
  choose('Block explorer', 'Cardanoscan');
  cy.press(Cypress.Keyboard.Keys.RIGHT);
  cy.focused()
    .should('have.text', 'Cexplorer')
    .and('have.attr', 'aria-checked', 'true');
  cy.press(Cypress.Keyboard.Keys.TAB);
  cy.focused().should('have.text', '1694.io');
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.get('.mobile-menu-dialog [data-preferences-entry]').should('be.focused');
});

it('keeps keyboard-focused settings and actions fully visible at 360×204', () => {
  cy.viewport(360, 204);
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.localStorage.removeItem('1694.preferences');
    },
  });
  openWallet();
  cy.get('[role=dialog]').should(($dialog) => {
    expect($dialog[0].scrollWidth).to.equal($dialog[0].clientWidth);
  });

  function expectVisibleFocus(name: string) {
    cy.focused().should(($focused) => {
      const control = $focused[0];
      const rect = control.getBoundingClientRect();
      const win = control.ownerDocument.defaultView!;
      const labelId = control.getAttribute('aria-labelledby');
      const label = labelId && control.ownerDocument.getElementById(labelId);
      expect(
        label ? label.textContent?.trim() : control.textContent?.trim(),
      ).to.equal(name);
      const dialog = control.closest('[role=dialog]')!;
      expect(dialog).not.to.be.null;
      expect(rect.top).to.be.at.least(0);
      expect(rect.bottom).to.be.at.most(win.innerHeight);
      for (
        let ancestor = control.parentElement;
        ancestor && dialog.contains(ancestor);
        ancestor = ancestor.parentElement
      ) {
        if (win.getComputedStyle(ancestor).overflowY === 'visible') continue;
        const top = ancestor.getBoundingClientRect().top + ancestor.clientTop;
        expect(rect.top, 'above scrollport').to.be.at.least(top - 1);
        expect(rect.bottom, 'below scrollport').to.be.at.most(
          top + ancestor.clientHeight + 1,
        );
      }
    });
  }

  cy.press(Cypress.Keyboard.Keys.TAB);
  expectVisibleFocus('Close');
  cy.press(Cypress.Keyboard.Keys.TAB);
  expectVisibleFocus('Cardanoscan');
  cy.press(Cypress.Keyboard.Keys.RIGHT);
  expectVisibleFocus('Cexplorer');
  cy.focused().should('have.attr', 'aria-checked', 'true');
  for (const name of [
    '1694.io',
    'Open GovTool (opens in a new tab)',
    'System',
    'Language',
    'Full',
    'Date',
    'UTC',
    'Done',
    'Reset to defaults',
  ]) {
    cy.press(Cypress.Keyboard.Keys.TAB);
    expectVisibleFocus(name);
  }
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.contains('[role=radio][aria-checked=true]', 'Cardanoscan').should('exist');
  cy.contains('[role=dialog] button', 'Done').focus();
  expectVisibleFocus('Done');
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.get('[role=dialog]').should('not.exist');
  cy.get('[data-preferences-entry]').should('be.focused');

  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.get('[role=dialog]').should('contain', 'Preferences');
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.get('[role=dialog]').should('not.exist');
  cy.get('[data-preferences-entry]').should('be.focused');
});

it('language navigation reopens Preferences on the same page, preserves URL and synchronizes the header', () => {
  cy.viewport(1280, 900);
  cy.visit('/en?search=ada#votes');
  openWallet();
  cy.get('[role=dialog] [role=combobox]').click();
  cy.contains('[role=option]', 'Kiswahili').click();
  cy.location('pathname').should('equal', '/sw');
  cy.location('search').should('equal', '?search=ada');
  cy.location('hash').should('equal', '#votes');
  cy.get('[role=dialog]').should('contain', sw.preferences.title);
  cy.get('[role=dialog] [role=combobox]').should('contain', 'Kiswahili');
  cy.contains('[role=dialog] button', sw.preferences.done).click();
  cy.get('[data-wallet-trigger]').should('be.focused');
  cy.get('header button').filter('[aria-label*="Kiswahili"]').should('exist');
});

it('storage refusal explains duration and Retry saves all selected values', () => {
  cy.viewport(375, 900);
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.localStorage.clear();
      const setItem = win.Storage.prototype.setItem;
      cy.stub(win.Storage.prototype, 'setItem')
        .callsFake(function (this: Storage, key: string, value: string) {
          if (key === '1694.preferences')
            throw new win.DOMException('full', 'QuotaExceededError');
          return setItem.call(this, key, value);
        })
        .as('storageWrite');
    },
  });
  openWallet();
  choose('Governance action view', 'GovTool');
  cy.get('[role=dialog] [role=alert]')
    .should('contain', 'storage is full')
    .and('contain', 'until you close it');
  cy.get('@storageWrite').invoke('restore');
  cy.contains('[role=dialog] button', 'Try again').click();
  cy.get('[role=dialog] [role=alert]').should('not.exist');
  cy.window().then((win) =>
    expect(
      JSON.parse(win.localStorage.getItem('1694.preferences')!)
        .governanceActionView,
    ).to.equal('govtool'),
  );
});

// The 1694.io action page is live since #424, so each view describes its own links.
it('describes and persists every governance action view', () => {
  const descriptions = {
    '1694.io': 'Action links open the action’s page on 1694.io.',
    GovTool:
      'Action links show the 1694.io page first, then GovTool. Where there is room for one link, it opens GovTool.',
    AdaStat:
      'Action links show the 1694.io page first, then AdaStat. Where there is room for one link, it opens AdaStat.',
  };
  cy.viewport(1280, 900);
  cy.visit('/en');
  openWallet();
  cy.contains('[role=dialog]', descriptions['1694.io']).should('be.visible');
  cy.contains('[role=radio][aria-checked=true]', /^1694\.io$/).should('exist');
  for (const value of ['GovTool', 'AdaStat', '1694.io'] as const) {
    choose('Governance action view', value);
    cy.reload();
    openWallet();
    cy.contains('[role=radio][aria-checked=true]', value).should('exist');
    cy.contains('[role=dialog]', descriptions[value]).should('be.visible');
  }
});

it('keyboard-only account entry opens Preferences and Done returns to the row', () => {
  cy.viewport(1280, 900);
  cy.visit('/en');
  cy.get('[data-wallet-trigger]').focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.contains('[role=menuitem]', 'Preferences').focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.get('[role=dialog]').should('contain', 'Preferences');
  cy.contains('[role=dialog] button', 'Done').click();
  cy.get('[data-preferences-entry]').should('be.focused');
});
