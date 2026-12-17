import { defineConfig } from 'cypress';
import { loadInventory } from './cypress/spec-inventory.mjs';

const inventory = loadInventory(process.cwd());

export default defineConfig({
  chromeWebSecurity: false,
  retries: 1,
  // Busy CI nodes run several times slower than a workstation.
  defaultCommandTimeout: 6000,
  watchForFileChanges: false,
  video: true,
  screenshotOnRunFailure: true,
  videosFolder: './cypress/videos',
  screenshotsFolder: './cypress/screenshots',
  fixturesFolder: './cypress/fixtures',
  expose: {
    backendUrl: process.env.CYPRESS_BACKEND_URL || 'http://backend:8000',
    footerNetwork:
      process.env.NEXT_PUBLIC_NETWORK_ID === '1' ? 'mainnet' : 'preview',
    notesLocalePublicSeed: process.env.CYPRESS_NOTES_LOCALE_PUBLIC_SEED === '1',
  },
  e2e: {
    setupNodeEvents(on, config) {
      for (const spec of inventory.active) console.log(`ACTIVE ${spec}`);
      for (const entry of inventory.quarantine) {
        console.log(
          `QUARANTINED ${entry.spec}: ${entry.reason} (${entry.ticket})`,
        );
      }
      return config;
    },
    baseUrl: process.env.CYPRESS_BASE_URL || 'http://frontend:3000',
    excludeSpecPattern: inventory.quarantine.map(
      (entry) => `cypress/e2e/${entry.spec}`,
    ),
  },

  component: {
    devServer: {
      framework: 'next',
      bundler: 'webpack',
    },
  },
});
