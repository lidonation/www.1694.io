import F from '../../src/tests/lib/cardano/cslFixtures.json';
for (const width of [375, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`delegation review at ${width}px ${theme}`, () => {
      beforeEach(() => {
        cy.viewport(width, 900);
        cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
        cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
          ...F.protocol,
          key_deposit: '3500000',
        });
        cy.intercept('GET', '**/voters/*/delegation', {
          drep_view: F.keys.drepCip105,
        });
        cy.intercept('GET', '**/dreps/*/voter', (req) =>
          req.reply({
            metadata: {
              json_metadata: {
                body: {
                  givenName: req.url.includes(F.keys.targetDrep)
                    ? 'Ada Lovelace'
                    : 'Grace Hopper',
                },
              },
            },
          }),
        );
        cy.visit('/en/dev/delegation');
        cy.get('[data-delegation-ready=true]').should('exist');
        cy.get('html')
          .invoke('attr', 'data-theme', theme)
          .invoke('addClass', `scheme-${theme}`);
      });
      it('shows full replacement/deposit details, title focus, reflow and Escape dismissal without sending', () => {
        cy.contains('button', 'deposit').click();
        // The exact amount is repeated for its tooltip, so match the visible start.
        cy.contains(
          '[role="dialog"]',
          /A refundable deposit of ₳\s3\.50/,
        ).should('be.visible');
        cy.get('[role="dialog"]')
          .should('contain.text', 'replacing your delegation to Grace Hopper')
          .and('contain.text', F.keys.targetDrep);
        cy.focused().should('have.text', 'Delegate to Ada Lovelace?');
        cy.get('[role="dialog"]').then(($dialog) => {
          const r = $dialog[0].getBoundingClientRect();
          expect(r.left).to.be.at.least(0);
          expect(r.right).to.be.at.most(width);
          expect($dialog[0].scrollWidth).to.be.at.most($dialog[0].clientWidth);
        });
        cy.get('[role="dialog"]').should('have.length', 1);
        cy.screenshot(`delegation-${width}-${theme}`, {
          capture: 'viewport',
          disableTimersAndAnimations: false,
        });
        cy.get('[role="dialog"]').type('{esc}');
        cy.get('[role="dialog"]').should('not.exist');
        cy.get('output').should('have.text', '0');
      });
      it('requires confirmation for retired DReps and offers offline signing before upload', () => {
        cy.contains('button', 'retired').click();
        cy.contains('A retired DRep does not vote').should('be.visible');
        cy.contains('button', 'Choose another DRep').click();
        cy.contains('button', 'signer').click();
        cy.contains('button', 'Continue in wallet')
          .should('not.be.disabled')
          .click();
        cy.contains('You signed in with CardanoSigner').should('be.visible');
        cy.get('output').should('have.text', '0');
        cy.contains('button', 'Sign offline').click();
        cy.contains('Upload the signed transaction').should('be.visible');
        cy.contains('button', 'Submit signed transaction').should(
          'be.disabled',
        );
        cy.get('input[type="file"]').selectFile({
          contents: Cypress.Buffer.from('{}'),
          fileName: 'delegation.signed',
        });
        cy.contains('button', 'Submit signed transaction').click();
        cy.get('output').should('have.text', '1');
      });
    });
  }
}
for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`delegation outcomes at ${width}px ${theme}`, () => {
      beforeEach(() => {
        cy.viewport(width, 900);
        cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
        cy.intercept('GET', '**/dreps/epochs/latest/parameters', F.protocol);
        cy.visit('/en/dev/delegation');
        cy.get('[data-delegation-ready=true]').should('exist');
        cy.get('html')
          .invoke('attr', 'data-theme', theme)
          .invoke('addClass', `scheme-${theme}`);
      });
      for (const state of [
        'declined',
        'rejected',
        'submitted',
        'confirmed',
        'timedOut',
      ]) {
        it(`shows ${state}, reflows, names its actions, and dismisses with Escape`, () => {
          cy.contains('button', new RegExp(`^${state}$`)).click();
          cy.get('[role="dialog"]')
            .should('be.visible')
            .then(($dialog) => {
              const r = $dialog[0].getBoundingClientRect();
              expect(r.left).to.be.at.least(0);
              expect(r.right).to.be.at.most(width);
              expect(r.bottom).to.be.at.most(900);
              expect($dialog[0].scrollWidth).to.be.at.most(
                $dialog[0].clientWidth,
              );
            });
          cy.focused().should('have.attr', 'tabindex', '-1');
          if (state === 'timedOut') {
            cy.contains('button', 'Try again').should('not.exist');
            cy.contains('button', 'Check again').should('be.visible').click();
            cy.contains('Signed in your wallet').should('be.visible');
            cy.get('output').should('have.text', '0');
          } else if (state === 'submitted') {
            cy.get('[role="dialog"] li').should('have.length', 3);
            cy.get('[role="dialog"] a[target="_blank"]')
              .should('have.attr', 'href')
              .and('include', 'cardanoscan.io/transaction/');
          } else if (state === 'confirmed') {
            cy.contains('You now delegate to Ada Lovelace').should(
              'be.visible',
            );
            cy.contains('a', 'View their timeline')
              .should('have.attr', 'href')
              .and('include', '/timeline');
          } else {
            cy.contains('You still delegate to Grace Hopper.').should(
              'be.visible',
            );
            cy.contains('button', 'Try again').should('be.visible');
          }
          cy.screenshot(`delegation-outcome-${state}-${width}-${theme}`, {
            capture: 'viewport',
          });
          cy.get('[role="dialog"]').type('{esc}');
          cy.get('[role="dialog"]').should('not.exist');
          cy.contains('button', new RegExp(`^${state}$`)).should('have.focus');
        });
      }
    });
  }
}
