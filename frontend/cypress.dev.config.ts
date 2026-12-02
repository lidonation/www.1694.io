import { defineConfig } from 'cypress';

export default defineConfig({
  retries: 0,
  video: false,
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL ?? 'http://localhost:3000',
    specPattern: 'cypress/dev/**/*.cy.ts',
    supportFile: false,
    setupNodeEvents(on) {
      if (!process.env.DEV_BROWSER_WIDTH) return;
      on('before:browser:launch', (browser, launchOptions) => {
        const width = Number(process.env.DEV_BROWSER_WIDTH);
        if (browser.name === 'electron') {
          launchOptions.preferences.width = width;
          launchOptions.preferences.height = 1440;
        } else if (browser.family === 'chromium') {
          launchOptions.args.push(`--window-size=${width},1440`);
        }
        return launchOptions;
      });
    },
  },
});
