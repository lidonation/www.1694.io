import assert from 'node:assert/strict';
import { createPulseBrowserFixture } from './pulse-browser-fixture.mjs';
import { verifyPulseKeyboard } from './pulse-keyboard.mjs';
import { createServer } from 'node:http';
import { createServer as tcpServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { pulseFixtureCursor } from '../src/tests/fixtures/pulse.ts';
const require = createRequire(import.meta.url);
process.env.DEV_BROWSER_WIDTH ??= '1800';
const fixture = createPulseBrowserFixture();
const { requests } = fixture;
const api = createServer(fixture.handle);
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const apiUrl = `http://127.0.0.1:${api.address().port}/api`;
const listener = tcpServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((r) => listener.close(r));
const server = spawn(
  process.execPath,
  [
    require.resolve('next/dist/bin/next'),
    'dev',
    '--webpack',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(port),
  ],
  {
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_BASE_URL_API: apiUrl,
      NEXT_PUBLIC_NETWORK_ID: '0',
      NEXT_PUBLIC_NETWORK_MODE: 'preview',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
server.stdout.on('data', (chunk) => process.stdout.write(chunk));
server.stderr.on('data', (chunk) => process.stderr.write(chunk));
const stop = () => {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
};
process.once('exit', stop);
try {
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 240; i++) {
    try {
      const r = await fetch(base + '/api/healthz', {
        signal: AbortSignal.timeout(2000),
      });
      if (r.ok) break;
    } catch {}
    await delay(500);
    if (i === 239) throw new Error('Next did not start');
  }
  const response = await fetch(
    base + `/en/cardano-governance-pulse?at=${pulseFixtureCursor(240)}`,
    { signal: AbortSignal.timeout(120000) },
  );
  assert.equal(response.status, 200);
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(await response.text());
  dom.window.document.querySelectorAll('script').forEach((el) => el.remove());
  assert.ok(dom.window.document.querySelector('[data-entry-id="note:240"]'));
  dom.window.close();
  assert.ok(
    requests
      .filter((r) => r.path.endsWith('/misc/activity'))
      .every((r) => !r.cookie && !r.authorization),
  );
  if (
    !process.env.PULSE_BROWSER_SPEC ||
    process.env.PULSE_BROWSER_SPEC.includes('pulseDelegations')
  ) {
    fixture.setGroupCount(14);
    await verifyPulseKeyboard(base);
    fixture.setGroupCount(0);
  }
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    configFile: 'cypress.dev.config.ts',
    config: {
      baseUrl: base,
      specPattern: process.env.PULSE_BROWSER_SPEC
        ? [process.env.PULSE_BROWSER_SPEC]
        : [
            'cypress/dev/pulse.cy.ts',
            'cypress/dev/pulseFilters.cy.ts',
            'cypress/dev/pulseDelegations.cy.ts',
          ],
      screenshotsFolder: 'cypress/screenshots/pulse',
    },
    expose: {
      pulseLocales: process.env.PULSE_BROWSER_LOCALES?.split(','),
      pulseFixtureUrl: apiUrl.replace(/\/api$/, '') + '/__pulse',
      pulseAnchor: pulseFixtureCursor(240),
    },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Pulse browser verification failed');
  console.log('Pulse script-stripped SSR and browser checks passed.');
} finally {
  process.removeListener('exit', stop);
  stop();
}
