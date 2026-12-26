// Isolated production verification against a mainnet fixture API. NEXT_PUBLIC_*
// is inlined at build time, so build first with NEXT_PUBLIC_NETWORK_ID=1
// NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19465 (or CONSTITUTION_API_PORT).
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createConstitutionFixture } from './constitution-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const apiData = createConstitutionFixture('mainnet');
const api = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  url.pathname = url.pathname.replace(/^\/api\//, '/');
  const data = apiData(url);
  response.writeHead(data ? 200 : 404, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(data ?? {}));
});
api.listen(Number(process.env.CONSTITUTION_API_PORT ?? 19465), '127.0.0.1');
await once(api, 'listening');
const backendUrl = `http://127.0.0.1:${api.address().port}`;
const route = '/en/learn/cardano-governance-constitution';
try {
  await runProductionCypress({
    port: Number(process.env.CONSTITUTION_BROWSER_PORT ?? 19466),
    label: 'Constitution',
    backendUrl,
    readyPath: route,
    env: { NEXT_PUBLIC_BASE_URL_API: backendUrl },
    specs: ['cypress/fixturesBrowser/constitution-reader.cy.ts'],
    async verify(base) {
      const html = await (await fetch(`${base}${route}`)).text();
      if (!html.includes('<h3 id="article-i"'))
        throw new Error('Article heading was not rendered on the server');
    },
  });
} finally {
  await new Promise((resolve) => api.close(resolve));
}
