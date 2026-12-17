import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    specPattern: [
      'cypress/fixturesBrowser/directoryToolbar.cy.ts',
      'cypress/fixturesBrowser/directoryList.cy.ts',
      'cypress/e2e/GetDReps/getDReps.cy.ts',
      'cypress/fixturesBrowser/directoryDelegation.cy.ts',
    ],
  },
});
