import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

/** An existing production build that can go away and come back as a new release. */
export async function offlineSite(env = {}) {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  cpSync('public', '.next/standalone/public', { recursive: true });
  cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });

  let server;
  return {
    base,
    async start(build) {
      server = spawn(process.execPath, ['.next/standalone/server.js'], {
        env: {
          ...process.env,
          NODE_ENV: 'production',
          HOSTNAME: '127.0.0.1',
          PORT: String(port),
          NEXT_PUBLIC_RELEASE_VERSION: 'v1.0.0',
          NEXT_PUBLIC_BUILD_NUMBER: build,
          ...env,
        },
        stdio: ['ignore', 'ignore', 'inherit'],
      });
      for (let attempt = 0; attempt < 240; attempt++) {
        assert.equal(server.exitCode, null, 'Production server exited');
        const response = await fetch(`${base}/en/sitemap`).catch(() => null);
        await response?.body?.cancel();
        if (response?.ok) return;
        await delay(250);
      }
      assert.fail('Production server did not become ready');
    },
    async stop() {
      if (!server || server.exitCode !== null || server.signalCode) return;
      const exited = once(server, 'exit');
      server.kill('SIGKILL');
      await exited;
    },
  };
}
