import { defineConfig } from 'cypress';

export default defineConfig({
  retries: 0,
  video: false,
  e2e: {
    supportFile: false,
    setupNodeEvents(on) {
      on('before:browser:launch', (browser, launchOptions) => {
        if (browser.name === 'electron') {
          launchOptions.preferences.width = 1920;
          launchOptions.preferences.height = 1080;
        } else if (browser.family === 'chromium') {
          launchOptions.args.push(
            '--window-size=1920,1080',
            '--force-device-scale-factor=1',
          );
        }
        return launchOptions;
      });
    },
  },
});
