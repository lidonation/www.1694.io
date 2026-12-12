import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    supportFile: 'cypress/support/profileFixture.ts',
    specPattern: [
      'cypress/fixturesBrowser/profileFrame.cy.ts',
      'cypress/e2e/Profiles/profile.cy.ts',
      'cypress/fixturesBrowser/profileLocales.cy.ts',
      'cypress/fixturesBrowser/publicProfile.cy.ts',
      'cypress/fixturesBrowser/profileOwnership.cy.ts',
    ],
  },
});
