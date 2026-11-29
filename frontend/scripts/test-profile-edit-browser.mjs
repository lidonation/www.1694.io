import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { cpSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:39998/api',
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
  NEXT_PUBLIC_IPFS_GATEWAY:
    process.env.NEXT_PUBLIC_IPFS_GATEWAY || 'https://ipfs.example.invalid',
};
if (!process.env.PROFILE_EDIT_REUSE_BUILD) {
  const build = spawn('pnpm', ['build'], { stdio: 'inherit', env });
  const [code] = await once(build, 'exit');
  if (code !== 0) throw new Error('Build failed');
}
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  stdio: 'inherit',
  env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
});
const running = () => server.exitCode === null && server.signalCode === null;
// An interrupted run must not leave the production server listening.
const stopOnExit = () => running() && server.kill('SIGTERM');
process.once('exit', stopOnExit);
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
])
  process.once(signal, () => process.exit(code));
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error('Server exited');
    try {
      ready = (await fetch(`http://127.0.0.1:${port}/en`)).ok;
    } catch {}
    if (ready) break;
    await delay(1000);
  }
  if (!ready) throw new Error('Server not ready');
  const result = await require('cypress').run({
    configFile: 'cypress.config.ts',
    spec:
      process.env.PROFILE_BROWSER_SPEC ||
      'cypress/e2e/WalletConnection/editProfile.cy.ts',
    browser: process.env.CYPRESS_BROWSER || 'electron',
    config: {
      baseUrl: `http://127.0.0.1:${port}`,
      video: false,
      retries: 0,
      defaultCommandTimeout: 10000,
    },
    expose: { backendUrl: env.NEXT_PUBLIC_BASE_URL_API },
  });
  if (
    result.status === 'failed' ||
    result.totalFailed ||
    result.totalTests === 0
  )
    throw new Error('Profile Edit browser tests failed');
} finally {
  process.removeListener('exit', stopOnExit);
  // Waiting for 'exit' after it already fired would never resolve.
  if (running()) {
    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await exited;
  }
}
