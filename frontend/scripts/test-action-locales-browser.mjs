import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { startActionPageStatesFixture } from './action-page-states-fixture.mjs';
import { startActionStatesFixture } from './action-states-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

// Weblate capture driver only; the governance-action locale browser spec was retired.
if (process.env.WEBLATE_CAPTURE !== '1')
  throw new Error('Run through pnpm capture:weblate (WEBLATE_CAPTURE=1)');
delete process.env.WEBLATE_TOKEN;
const list = await startActionStatesFixture();
let detail;
let proxy;
try {
  detail = await startActionPageStatesFixture();
  proxy = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://127.0.0.1');
      const origin = ['/governance-actions', '/__action-list-fixture'].includes(
        path.pathname,
      )
        ? list.origin
        : detail.origin;
      const result = await fetch(origin + path.pathname + path.search, {
        method: request.method,
        ...(request.method === 'POST' ? { body: request, duplex: 'half' } : {}),
        headers: { 'Content-Type': 'application/json' },
      });
      response.writeHead(result.status, {
        'Content-Type':
          result.headers.get('content-type') ?? 'application/json',
      });
      response.end(await result.text());
    } catch (error) {
      console.error(error);
      response.writeHead(500).end('{}');
    }
  });
  proxy.listen(19480, '127.0.0.1');
  await once(proxy, 'listening');
  const backendUrl = 'http://127.0.0.1:19480';
  const capture = process.env.WEBLATE_CAPTURE === '1';
  // WEBLATE_TOKEN was removed from process.env above, so the copy omits it.
  const env = { ...process.env, NEXT_PUBLIC_BASE_URL_API: backendUrl };
  if (process.env.ACTION_LOCALES_REUSE_BUILD === '1') {
    const manifest = await readFile(
      '.next/server/app-paths-manifest.json',
      'utf8',
    );
    if (manifest.includes('/api/weblate-capture/route') !== capture)
      throw new Error('Cannot reuse a build from a different capture mode');
  } else {
    const child = spawn('pnpm', ['build'], { env, stdio: 'inherit' });
    const [code] = await once(child, 'exit');
    if (code !== 0) throw new Error(`Governance locale build failed (${code})`);
  }
  await runProductionCypress({
    port: 19481,
    label: 'Governance action locales',
    backendUrl,
    env: { NEXT_PUBLIC_BASE_URL_API: backendUrl },
    captureSuite: 'action-locales',
    specs: ['cypress/weblate/action-locales.cy.ts'],
  });
} finally {
  if (proxy?.listening) await new Promise((resolve) => proxy.close(resolve));
  await detail?.close();
  await list.close();
}
