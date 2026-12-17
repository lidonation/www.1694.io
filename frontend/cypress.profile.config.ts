import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    supportFile: 'cypress/support/profileFixture.ts',
    specPattern: ['cypress/fixturesBrowser/publicProfile.cy.ts'],
  },
});
