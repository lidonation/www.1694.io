import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    specPattern: [
      'cypress/fixturesBrowser/profileFrame.cy.ts',
      'cypress/fixturesBrowser/profileLocales.cy.ts',
      'cypress/fixturesBrowser/publicProfile.cy.ts',
      'cypress/fixturesBrowser/profileOwnership.cy.ts',
    ],
  },
});
