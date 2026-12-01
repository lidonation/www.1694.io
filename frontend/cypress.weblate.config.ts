import { defineConfig } from 'cypress';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CaptureManifest } from './scripts/weblate/contracts';
const output = path.resolve('weblate-captures');
export default defineConfig({
  video: false,
  retries: 0,
  screenshotOnRunFailure: false,
  defaultCommandTimeout: 20000,
  e2e: {
    specPattern: 'cypress/weblate/**/*.cy.ts',
    supportFile: 'cypress/support/weblateCapture.ts',
    setupNodeEvents(on) {
      mkdirSync(output, { recursive: true });
      on('after:screenshot', (details) => {
        if (!/^1694-en-[a-z0-9-]+-(375|1280)$/.test(details.name))
          throw new Error('Invalid capture name');
        copyFileSync(details.path, path.join(output, `${details.name}.png`));
      });
      on('task', {
        'weblate:record'(image) {
          const file = path.join(output, 'manifest.json');
          let manifest: CaptureManifest;
          try {
            manifest = JSON.parse(readFileSync(file, 'utf8'));
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            manifest = { version: 1, screenshots: [] };
          }
          manifest.screenshots = manifest.screenshots.filter(
            (entry) => entry.name !== image.name,
          );
          manifest.screenshots.push(image);
          manifest.screenshots.sort((a, b) => a.name.localeCompare(b.name));
          writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
          return null;
        },
      });
    },
  },
});
