import { defineConfig } from 'cypress';

// Read-only checks of a deployed build (#390). Point CYPRESS_BASE_URL at the
// environment under test; Preview is the default.
export default defineConfig({
  video: false,
  retries: 0,
  defaultCommandTimeout: 10_000,
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || 'https://preview.1694.io',
    supportFile: false,
    specPattern: 'cypress/preview/budget-proposals.cy.ts',
  },
});
