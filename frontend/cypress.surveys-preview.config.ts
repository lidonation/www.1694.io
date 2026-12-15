import { defineConfig } from 'cypress';

// Read-only deployed Preview checks; no mock wallet, sessions or submissions.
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
    specPattern: 'cypress/preview/surveys.cy.ts',
  },
});
