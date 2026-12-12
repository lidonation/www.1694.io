import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    specPattern: [
      'cypress/e2e/GetDReps/drepNavList.cy.ts',
      'cypress/e2e/GetDReps/directoryFigures.cy.ts',
      'cypress/fixturesBrowser/directoryFrame.cy.ts',
      'cypress/fixturesBrowser/directoryToolbar.cy.ts',
      'cypress/fixturesBrowser/directoryList.cy.ts',
      'cypress/fixturesBrowser/directoryMatch.cy.ts',
      'cypress/fixturesBrowser/directoryId.cy.ts',
      'cypress/e2e/GetDReps/getDReps.cy.ts',
      'cypress/fixturesBrowser/directoryStates.cy.ts',
      'cypress/fixturesBrowser/directoryDelegation.cy.ts',
      'cypress/fixturesBrowser/directoryAcceptance.cy.ts',
      'cypress/fixturesBrowser/directoryLanguages.cy.ts',
      'cypress/fixturesBrowser/directoryReturn.cy.ts',
    ],
  },
});
