import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { runProductionCypress } from './run-production-cypress.mjs';
import { serveMboDetail } from './mbo-detail-fixture.mjs';

const groups = readFileSync(
  new URL('../cypress/fixtures/mbo-groups.json', import.meta.url),
);
let mode = 'ready';
let loadingExpired = false;
const pending = new Set();
const releasePending = () => {
  for (const release of pending) release();
};
const api = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/test/mbo-recovery' && request.method === 'POST') {
    mode = url.searchParams.get('mode');
    response.writeHead(204).end();
    return;
  }
  if (url.pathname === '/funding-groups' && mode === 'no-directory') {
    response.writeHead(503).end();
    return;
  }
  if (url.pathname === '/funding-groups/pragma') {
    if (mode === 'failed') {
      response.writeHead(503).end();
      return;
    }
    if (mode === 'slow') {
      const release = () => {
        clearTimeout(deadline);
        pending.delete(release);
        serveMboDetail(request, response, url);
      };
      const deadline = setTimeout(() => {
        loadingExpired = true;
        release();
      }, 4500);
      pending.add(release);
      return;
    }
  }
  if (serveMboDetail(request, response, url)) return;
  const path = url.pathname;
  response.writeHead(path === '/funding-groups' ? 200 : 404, {
    'Content-Type': 'application/json',
  });
  response.end(path === '/funding-groups' ? groups : '{}');
});
api.listen(19468, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19469,
    label: 'MBO routes',
    backendUrl: 'http://127.0.0.1:19468',
    env: { NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19468' },
    readyPath: '/en/cardano-mbos-groups',
    specs: ['cypress/dev/mboRoutes.cy.ts'],
    async verify(base) {
      mode = 'slow';
      try {
        const page = await fetch(`${base}/en/cardano-mbos-groups/pragma`, {
          headers: { Accept: 'text/html' },
          signal: AbortSignal.timeout(10000),
        });
        const reader = page.body
          .pipeThrough(new TextDecoderStream())
          .getReader();
        let markup = '';
        while (!markup.includes('data-mbo-recovery="loading"')) {
          const { value, done } = await reader.read();
          if (done || loadingExpired) {
            throw new Error(
              'The group layout did not stream a loading state before the detail read.',
            );
          }
          markup += value;
        }
        if (loadingExpired)
          throw new Error(
            'The loading state arrived after the detail read completed.',
          );
        mode = 'ready';
        releasePending();
        while (!(await reader.read()).done) {
          /* Drain the completed document. */
        }
      } finally {
        mode = 'ready';
        releasePending();
      }
    },
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
