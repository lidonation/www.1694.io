import F from '../../src/tests/lib/cardano/cslFixtures.json';
export {};
for (const width of [375, 1280]) {
  for (const scenario of [
    'reference-labels',
    'reference-absent',
    'reference-rationale',
    'reference-loading',
    'reference-failed',
    'reference-tallies',
  ]) {
    it(`${scenario} at ${width}px`, () => {
      cy.viewport(width, 1000);
      if (scenario === 'reference-loading')
        cy.intercept('GET', '**/vote-rationale*', { delay: 15000, body: {} });
      else if (scenario === 'reference-rationale')
        cy.intercept('GET', '**/vote-rationale*', {
          body: {
            body: {
              comment:
                'A public rationale for this governance action.\n\n| Budget | Amount |\n| --- | --- |\n| Infrastructure | 100 ADA |',
            },
          },
        });
      else
        cy.intercept('GET', '**/vote-rationale*', {
          statusCode: 503,
          body: {},
        });
      cy.weblateVisit(`/en/dev/weblate?scenario=${scenario}`);
      cy.get(`[data-weblate-scenario=${scenario}]`).should('be.visible');
      if (scenario === 'reference-loading')
        cy.contains('Loading the rationale').should('be.visible');
      if (scenario === 'reference-failed')
        cy.contains('The rationale file could not be loaded.').should(
          'be.visible',
        );
      cy.weblate(scenario);
      if (scenario === 'reference-rationale') {
        cy.contains('button', 'Read full rationale').click();
        cy.get('table').should('be.visible');
        cy.weblate('reference-rationale-expanded');
        cy.get('[data-weblate-scenario] article')
          .first()
          .find('button')
          .first()
          .as('copyButton')
          .focus();
        cy.window().then((win) =>
          cy
            .wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves())
            .as('clipboardWrite'),
        );
        cy.get('@copyButton').click();
        cy.contains('[role=status]', 'Copied').should('be.visible');
        cy.weblate('reference-copy-success');
        cy.get('@clipboardWrite').invoke(
          'rejects',
          new Error('Clipboard blocked'),
        );
        cy.get('@copyButton').click();
        cy.contains('[role=status]', 'Could not copy').should('be.visible');
        cy.weblate('reference-copy-failed');
      }
    });
  }
  for (const mode of ['unavailable', 'available', 'storage']) {
    it(`Preferences ${mode} at ${width}px`, () => {
      cy.viewport(width, 1000);
      cy.weblateVisit(`/en/dev/weblate?scenario=preferences-${mode}`, {
        onBeforeLoad(win) {
          win.localStorage.clear();
          if (mode === 'storage') {
            cy.stub(win.Storage.prototype, 'setItem').throws(
              new win.DOMException('Blocked', 'QuotaExceededError'),
            );
          }
        },
      });
      cy.contains('[role=dialog]', 'Preferences').should('be.visible');
      cy.weblate(`preferences-${mode}-top`);
      if (mode === 'unavailable') {
        cy.get('[role=dialog] input[type=search]').type('zzz');
        cy.contains('[role=dialog]', 'No preference matches').should(
          'be.visible',
        );
        cy.weblate('preferences-no-match');
        cy.contains('[role=dialog] button', 'Changed (0)').click();
        cy.get('[role=dialog] input[type=search]').clear();
        cy.contains('[role=dialog]', 'Nothing changed').should('be.visible');
        cy.weblate('preferences-nothing-changed');
        cy.contains('[role=dialog] button', 'Changed (0)').click();
      }
      cy.contains('[role=dialog] button', 'Expand all').click();
      if (mode === 'available') {
        for (const brand of ['GovTool', 'AdaStat', '1694.io']) {
          cy.get('[role=radiogroup]')
            .filter(
              (_i, element) =>
                element.ownerDocument.getElementById(
                  element.getAttribute('aria-labelledby')!,
                )?.textContent === 'Governance action view',
            )
            .contains(
              '[role=radio]',
              new RegExp(`^${brand.replace('.', '\\.')}$`),
            )
            .scrollIntoView()
            .click()
            .should('have.attr', 'aria-checked', 'true');
          cy.contains(
            '[role=dialog]',
            brand === '1694.io' ? 'Action links open' : `then ${brand}.`,
          ).scrollIntoView();
          cy.weblate(
            `preferences-${mode}-${brand === '1694.io' ? '1694' : brand.toLowerCase()}`,
          );
        }
      } else {
        cy.contains('[role=radio]', 'Dark')
          .scrollIntoView()
          .click()
          .should('have.attr', 'aria-checked', 'true');
        cy.get(
          mode === 'storage'
            ? '[role=dialog] [role=alert]'
            : '[role=dialog] [role=status]',
        )
          .scrollIntoView()
          .should('be.visible');
        cy.weblate(`preferences-${mode}-saved`);
      }
      // Every row is open now, so each needs its own place below the sticky search.
      for (const [row, state] of [
        ['Dates', 'dates'],
        ['Time of day', 'time'],
        ['Recently visited', 'bottom'],
      ]) {
        cy.contains('[role=dialog] h4', row).scrollIntoView({
          offset: { top: -300, left: 0 },
        });
        cy.weblate(`preferences-${mode}-${state}`);
      }
    });
  }
}

for (const width of [375, 1280]) {
  it(`Ownership and registration at ${width}px`, () => {
    cy.viewport(width, 1000);
    cy.weblateVisit('/en/dev/weblate?scenario=ownership');
    cy.get('[data-ownership-ready=true]').should('exist');
    cy.weblate('ownership-states');
    cy.contains('button', 'Open registration step').click();
    cy.get('[role=dialog]').should('be.visible');
    cy.weblate('ownership-registration');
  });
  it(`Delegation review, signing and results at ${width}px`, () => {
    cy.viewport(width, 1000);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
    cy.intercept('GET', '**/voters/*/delegation', {});
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', F.protocol);
    cy.weblateVisit('/en/dev/weblate?scenario=delegation');
    cy.get('[data-delegation-ready=true]').should('exist');
    for (const state of [
      'deposit',
      'retired',
      'signer',
      'declined',
      'rejected',
      'submitted',
      'confirmed',
      'timedOut',
    ]) {
      cy.contains('button', new RegExp(`^${state}$`)).click();
      cy.get('[role=dialog]').should('be.visible');
      cy.weblate(`delegation-${state.toLowerCase()}`);
      if (state === 'signer') {
        cy.contains('button', 'Continue in wallet').click();
        cy.contains('You signed in with CardanoSigner').should('be.visible');
        cy.weblate('delegation-signer-choice');
        cy.contains('button', 'Sign offline').click();
        cy.contains('Upload the signed transaction').should('be.visible');
        cy.weblate('delegation-offline');
      }
      cy.get('[role=dialog]').type('{esc}');
      cy.get('[role=dialog]').should('not.exist');
    }
  });
}
