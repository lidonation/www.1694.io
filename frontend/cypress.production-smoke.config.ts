import { defineConfig } from 'cypress';

// Explicit opt-in: never point the ordinary test suite at a live deployment.
const baseUrl = process.env.SMOKE_BASE_URL;
if (!baseUrl) throw new Error('Set SMOKE_BASE_URL explicitly');
const url = new URL(baseUrl);
if (
  url.username ||
  url.password ||
  url.pathname !== '/' ||
  url.search ||
  url.hash ||
  (url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname)
    ))
) {
  throw new Error('Use an HTTPS origin or a disposable loopback HTTP origin');
}

export default defineConfig({
  retries: 0,
  video: false,
  defaultCommandTimeout: 15000,
  e2e: {
    baseUrl,
    specPattern: 'cypress/production-smoke/assets.cy.ts',
    supportFile: false,
  },
});
