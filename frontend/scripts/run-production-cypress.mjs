import { captureOptions } from './weblate/browser-options.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';

const require = createRequire(import.meta.url);

/**
 * Serve the standalone production build on a loopback port and run Cypress
 * specs against it once it answers `readyPath`. Refuses an occupied port, so
 * the specs never talk to some other listener, and always stops the server.
 */
export async function runProductionCypress({
  port,
  specs,
  label,
  backendUrl,
  env = {},
  readyPath = '/en/cardano-governance-actions',
  verify,
  captureSuite,
}) {
  const base = `http://127.0.0.1:${port}`;
  let server;
  try {
    const probe = createServer().listen(port, '127.0.0.1');
    await once(probe, 'listening');
    await new Promise((resolve) => probe.close(resolve));
    cpSync('public', '.next/standalone/public', { recursive: true });
    cpSync('.next/static', '.next/standalone/.next/static', {
      recursive: true,
    });
    server = spawn(process.execPath, ['.next/standalone/server.js'], {
      env: {
        ...process.env,
        ...env,
        HOSTNAME: '127.0.0.1',
        PORT: String(port),
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    let startupError;
    server.on('error', (error) => {
      startupError = error;
    });
    let ready = false;
    for (let i = 0; i < 120; i++) {
      if (startupError) throw startupError;
      if (server.exitCode !== null)
        throw new Error('Production server exited before readiness');
      try {
        const response = await fetch(`${base}${readyPath}`);
        await response.body?.cancel();
        ready = response.ok;
      } catch {
        /* Wait for the production listener, not a remote service. */
      }
      if (ready) break;
      await delay(250);
    }
    if (!ready) throw new Error('Production server did not become ready');
    if (verify) await verify(base);
    const options = {
      browser: process.env.CYPRESS_BROWSER ?? 'electron',
      config: {
        baseUrl: base,
        retries: 0,
        video: false,
        specPattern: specs,
      },
      expose: { backendUrl },
    };
    const result = await require('cypress').run(
      captureSuite
        ? captureOptions(captureSuite, options, backendUrl)
        : options,
    );
    if (result.status === 'failed' || result.totalFailed || !result.totalTests)
      throw new Error(`${label} production checks failed`);
    console.log(
      `${label} production checks passed: ${result.totalPassed} tests.`,
    );
  } finally {
    if (server?.exitCode === null) {
      const exited = once(server, 'exit');
      server.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
  }
}
