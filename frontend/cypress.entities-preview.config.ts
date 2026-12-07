import { defineConfig } from 'cypress';

// Deliberately separate from stubbed entity tests: no sessions or writes.
export default defineConfig({
  video: false,
  retries: 0,
  defaultCommandTimeout: 10_000,
  expose: { backendUrl: 'https://preview-api.1694.io' },
  e2e: {
    baseUrl: 'https://preview.1694.io',
    supportFile: false,
    specPattern: 'cypress/preview/entities.cy.ts',
  },
});
