import record from '../fixtures/entity-record.json';

const directory = '/en/cardano-treasury-funded-entities';
const profile = `${directory}/kijani-labs`;

for (const width of [375, 1280]) {
  for (const [state, path, selector] of [
    ['directory', directory, '[data-entity-grid]'],
    ['profile', profile, '[data-entity-section="proposals"]'],
    ['record', `${profile}/record`, '[data-entity-record-state="loaded"]'],
    ['claim', `${profile}/claim`, 'main h1'],
    ['dispute', `${profile}/dispute`, 'main form'],
  ]) {
    it(`English Entities ${state} at ${width}px`, () => {
      cy.viewport(width, 1000);
      if (state === 'record')
        cy.intercept('GET', '**/entities/kijani-labs/record?*', {
          body: record,
        });
      cy.weblateVisit(path);
      cy.get(selector).first().should('be.visible');
      cy.weblate(`entities-${state}`);
    });
  }
}
