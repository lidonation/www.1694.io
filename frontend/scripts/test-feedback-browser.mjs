import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const base = `http://localhost:${port}`;
const server = spawn(
  process.execPath,
  [
    require.resolve('next/dist/bin/next'),
    ...(process.env.DEV_BROWSER_PRODUCTION === '1'
      ? ['start']
      : ['dev', '--webpack']),
    '--hostname',
    '127.0.0.1',
    '--port',
    `${port}`,
  ],
  {
    stdio: 'inherit',
    detached: true,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  },
);
function stopServer() {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}
process.once('exit', stopServer);
// Detached servers do not receive the terminal's cancellation signal.
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  process.once(signal, () => process.exit(code));
}
try {
  let ready = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null)
      throw new Error('Development server exited before becoming ready');
    try {
      const response = await fetch(
        `http://127.0.0.1:${port}${process.env.DEV_BROWSER_PATH ?? '/en/dev/components'}`,
        {
          signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        },
      );
      ready = response.ok;
      await response.body?.cancel();
    } catch {}
    if (ready) break;
    await delay(1000);
  }
  if (!ready)
    throw new Error('Development components page did not become ready');
  // Compile additional fixture routes before Cypress connects to the dev HMR socket.
  for (const path of (process.env.DEV_BROWSER_WARM_PATHS ?? '')
    .split(',')
    .filter(Boolean)) {
    if (!path.startsWith('/') || path.startsWith('//'))
      throw new Error('Warm paths must be local routes');
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      signal: AbortSignal.timeout(120000),
    });
    await response.body?.cancel();
    if (!response.ok)
      throw new Error(`Fixture warmup failed: ${response.status}`);
  }
  const result = await require('cypress').run({
    configFile: 'cypress.dev.config.ts',
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    config: {
      baseUrl: base,
      ...(process.env.DEV_BROWSER_SPEC
        ? { specPattern: process.env.DEV_BROWSER_SPEC }
        : {}),
    },
  });
  if (
    result.status === 'failed' ||
    result.totalFailed > 0 ||
    result.totalTests === 0
  )
    throw new Error('Feedback browser suite failed');
} finally {
  process.removeListener('exit', stopServer);
  stopServer();
}
