import 'cypress-axe';
import fixture from '../../fixtures/governance-action-cards.json';
const path = (id: string) => `/en/cardano-governance-actions/${id}`;
describe('governance action record cards (#420)', () => {
  for (const c of fixture.cases)
    for (const width of [375, 1280])
      for (const theme of ['light', 'dark'])
        it(`${c.name}, ${width}px, ${theme}: readable provenance, identity and anchor state`, () => {
          cy.intercept('**/auth/session', { statusCode: 401, body: {} });
          cy.viewport(width, 1000);
          cy.visit(path(c.record.id), {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get('[data-governance-action-detail]').should(
            'have.attr',
            'data-action-interactive',
            'true',
          );
          cy.contains('h2', 'Identity').should('be.visible');
          cy.contains(c.record.identity.txHash + '#0').should('be.visible');
          cy.contains('h2', 'Where it came from').should('be.visible');
          if (c.name === 'unreachable') {
            cy.get('main h1').should('have.text', 'Title unavailable');
            cy.contains('button', 'Try again').should('be.visible');
            cy.contains('a', 'Read on ipfs').should(
              'have.attr',
              'href',
              'https://ipfs.2lovelaces.com/cid/bafy-public/anchor.json',
            );
            cy.contains('h2', 'Status').should('be.visible');
            cy.contains('h2', 'Votes').should('be.visible');
          } else {
            cy.contains(c.record.anchor.abstract)
              .closest('[translate="no"]')
              .should('have.attr', 'translate', 'no');
            cy.contains('h3', 'Motivation').should('be.visible');
            cy.contains('h3', 'Rationale').should('be.visible');
            cy.contains('Last motivation paragraph.').should('be.visible');
            cy.contains('Last rationale paragraph.').should('be.visible');
            cy.contains('strong', 'Important Notes:').should('be.visible');
            cy.get(
              '[data-user-content] script, [data-user-content] iframe',
            ).should('not.exist');
            if (c.name === 'mismatch')
              cy.get('[role="alert"]').should(
                'contain',
                'The anchor file does not match its hash',
              );
          }
          if (c.name === 'enacted') {
            cy.get('[data-bar-part]').should('have.length', 5);
            cy.contains('Not attributable').should('be.visible');
          }
          if (c.name === 'milestones')
            cy.contains('Milestones completed: 3 of 12').should('be.visible');
          if (c.name === 'dropped')
            cy.contains('Would have been paid to').should('be.visible');
          if (c.name === 'mandate')
            cy.contains('a', 'View all 39 proposals').should(
              'have.attr',
              'href',
              '/en/cardano-governance-proposals?group=intersect&cycle=v2',
            );
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.injectAxe();
          cy.checkA11y('[data-governance-action-detail]');
          cy.get('html').should('have.attr', 'data-theme', theme);
          // Evidence captures are opt-in, so the blocking CI shards stay fast.
          if (Cypress.expose('capture420') === true)
            cy.screenshot(`420-${c.name}-${width}-${theme}`, {
              capture: 'fullPage',
            });
        });
  for (const width of [767, 768])
    it(`${width}px treasury facts use the specified breakpoint`, () => {
      cy.viewport(width, 1000);
      cy.visit(path(fixture.cases[0].record.id));
      cy.contains('h3', 'Awarded by this action')
        .parent()
        .parent()
        .then((el) => {
          expect(
            getComputedStyle(el[0]).gridTemplateColumns.split(' ').length,
          ).to.equal(width >= 768 ? 3 : 1);
        });
    });
  it('server HTML exposes provenance, units and failure state without trusting mismatched metadata descriptions', () => {
    for (const c of fixture.cases)
      cy.request(path(c.record.id)).then(({ body }) => {
        const doc = new DOMParser().parseFromString(body, 'text/html');
        const text = doc.querySelector('main')?.textContent;
        expect(text).to.contain('Where it came from').and.contain('Identity');
        if (c.name === 'mismatch') {
          expect(text).to.contain('Hash does not match');
          expect(doc.querySelector('meta[name="description"]')).to.equal(null);
        }
        if (c.name === 'unreachable')
          expect(text).to.contain('File not reached');
        if (c.name === 'enacted')
          expect(text).to.contain('₳').and.contain('2025 Cardano Budget');
      });
  });
  it('keyboard copy operates the full identity value and transaction respects explorer preference', () => {
    const c = fixture.cases[0];
    cy.visit(path(c.record.id), {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({
            v: 1,
            explorer: 'cexplorer',
            governanceActionView: 'govtool',
          }),
        );
      },
    });
    cy.get('[data-governance-action-detail]').should(
      'have.attr',
      'data-action-interactive',
      'true',
    );
    cy.window().then((win) =>
      cy
        .wrap(cy.stub(win.navigator.clipboard, 'writeText').resolves())
        .as('copy'),
    );
    cy.get('main h1').click();
    cy.contains('dt', 'CIP-129 ID').parent().find('button').focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.get('@copy').should('have.been.calledWith', c.record.id);
    cy.contains('a', 'View transaction')
      .should('have.attr', 'href')
      .and('contain', 'cexplorer.io/tx/');
  });
});
