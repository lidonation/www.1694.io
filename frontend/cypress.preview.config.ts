import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  retries: 0,
  e2e: {
    supportFile: false,
    specPattern: 'cypress/preview/directory.cy.ts',
  },
});
