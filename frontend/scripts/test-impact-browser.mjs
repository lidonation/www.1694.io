import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const probe = createServer();
if (process.env.IMPACT_BROWSER_REUSE_BUILD && !process.env.IMPACT_BROWSER_PORT)
  throw new Error('Reuse requires the original build-time IMPACT_BROWSER_PORT');
probe.listen(Number(process.env.IMPACT_BROWSER_PORT || 0), '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const base = `http://localhost:${port}`;
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `${base}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
let server;
function stopServer() {
  if (!server?.pid) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}
process.once('exit', stopServer);
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
])
  process.once(signal, () => process.exit(code));
try {
  if (!process.env.IMPACT_BROWSER_REUSE_BUILD) {
    const build = spawn('pnpm', ['build'], { env, stdio: 'inherit' });
    assert.equal((await once(build, 'exit'))[0], 0, 'Production build failed');
  }
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
  server = spawn(process.execPath, ['.next/standalone/server.js'], {
    env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
    stdio: 'inherit',
    detached: true,
  });
  let ready = false;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Production server exited');
    try {
      const response = await fetch(`${base}/api/healthz`, {
        signal: AbortSignal.timeout(3000),
      });
      await response.body?.cancel();
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Production server did not start');
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER || 'electron',
    configFile: 'cypress.dev.config.ts',
    config: { baseUrl: base, specPattern: ['cypress/e2e/Voters/impact.cy.ts'] },
    expose: { backendUrl: env.NEXT_PUBLIC_BASE_URL_API },
  });
  assert.ok(
    result.totalTests > 0 &&
      result.totalFailed === 0 &&
      result.status !== 'failed',
    'Impact browser checks failed',
  );
  console.log(`Impact: ${result.totalPassed} production browser tests passed.`);
} finally {
  process.removeListener('exit', stopServer);
  stopServer();
}
