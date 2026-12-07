import { defineConfig } from 'cypress';

// Read-only, signed-out Entities checks of a deployed build (#524), kept apart
// from the stubbed entity tests: no sessions or writes. Point CYPRESS_BASE_URL
// and CYPRESS_BACKEND_URL at the environment under test; Preview is the
// default for both.
export default defineConfig({
  video: false,
  retries: 0,
  defaultCommandTimeout: 10_000,
  expose: {
    backendUrl:
      process.env.CYPRESS_BACKEND_URL || 'https://preview-api.1694.io',
  },
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || 'https://preview.1694.io',
    supportFile: false,
    specPattern: 'cypress/preview/entities.cy.ts',
  },
});
