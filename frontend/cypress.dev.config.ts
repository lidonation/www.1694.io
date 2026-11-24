import { defineConfig } from 'cypress';

export default defineConfig({
  retries: 0,
  video: false,
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL ?? 'http://localhost:3000',
    specPattern: 'cypress/dev/**/*.cy.ts',
    supportFile: false,
  },
});
