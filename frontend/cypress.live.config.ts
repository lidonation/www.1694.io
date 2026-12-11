import { defineConfig } from 'cypress';

// Deliberately opt-in: the ordinary CI suite must never contact live APIs.
const baseUrl = process.env.PULSE_BASE_URL;
const apiUrl = process.env.PULSE_API_URL;
const network = process.env.PULSE_NETWORK;
for (const value of [baseUrl, apiUrl]) {
  if (!value)
    throw new Error('Set PULSE_BASE_URL and PULSE_API_URL explicitly');
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    (url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)
      ))
  )
    throw new Error(
      'Use HTTPS or a disposable loopback build, without credentials',
    );
}
if (!['preview', 'mainnet'].includes(network ?? ''))
  throw new Error('Set PULSE_NETWORK to preview or mainnet');

export default defineConfig({
  retries: 0,
  video: false,
  defaultCommandTimeout: 15000,
  expose: { pulseApiUrl: apiUrl, pulseNetwork: network },
  e2e: {
    baseUrl,
    specPattern: 'cypress/live/pulse.cy.ts',
    supportFile: false,
    setupNodeEvents(on) {
      on('before:browser:launch', (browser, launchOptions) => {
        if (browser.name === 'electron') {
          launchOptions.preferences.width = 1800;
          launchOptions.preferences.height = 1440;
        } else if (browser.family === 'chromium') {
          launchOptions.args.push('--window-size=1800,1440');
        }
        return launchOptions;
      });
    },
  },
});
