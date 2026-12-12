import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';

const directory = '/cardano-treasury-funded-entities';

for (const [locale, copy] of [
  ['de', de],
  ['ja', ja],
] as const) {
  it(`${locale}: directory, profile, visitor band and public forms fit at 375px`, () => {
    cy.viewport(375, 900);
    cy.visit(`/${locale}${directory}`);
    cy.get('main h1').should('have.text', copy.entityDirectory.title);
    cy.get('[data-entity-grid]').should('be.visible');
    checkWidth();
    const profile = `/${locale}${directory}/kijani-labs`;
    for (const tail of ['', '/dispute']) {
      cy.visit(`${profile}${tail}`);
      cy.get('main h1').should('be.visible');
      if (!tail) {
        cy.get('[data-entity-section="proposals"]').should('be.visible');
        cy.get('[data-ownership-state]').should('be.visible');
      }
      checkWidth();
    }
  });
}

function checkWidth() {
  cy.document().should((doc) => {
    expect(doc.documentElement.scrollWidth).to.be.at.most(375);
  });
}
