// Isolated production verification against a mainnet fixture API. NEXT_PUBLIC_*
// is inlined at build time, so build first with NEXT_PUBLIC_NETWORK_ID=1
// NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:19465 (or CONSTITUTION_API_PORT).
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { compareFixture } from './constitution-comparison-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const history = JSON.parse(
  readFileSync('cypress/fixtures/constitution/mainnet-matched.json', 'utf8'),
);
const text = {
  title: null,
  parts: [
    {
      slug: 'article-i',
      title: 'ARTICLE I. CARDANO BLOCKCHAIN TENETS',
      label: 'Article I',
      sections: [
        {
          slug: 'article-i-section-1',
          title: 'Section 1',
          blocks: Array.from({ length: 30 }, () => ({
            type: 'paragraph',
            text: `Original constitution text ${'unbroken'.repeat(24)}.`,
          })),
        },
      ],
    },
  ],
};
function apiData(path, query, version) {
  if (path === '/constitution') return history;
  if (path === '/constitution/compare')
    return compareFixture(history.versions, query);
  if (!version) return undefined;
  return {
    ...version,
    text,
    textSource: 'ipfs.2lovelaces.com',
    textCheck: 'match',
  };
}
const api = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname.replace(/^\/api\//, '/');
  const version = history.versions.find(
    ({ id }) => path === `/constitution/versions/${id}`,
  );
  const data = apiData(path, url.searchParams, version);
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
    specs: [
      'cypress/fixturesBrowser/constitution-reader.cy.ts',
      'cypress/fixturesBrowser/constitution-comparison.cy.ts',
    ],
    async verify(base) {
      const html = await (await fetch(`${base}${route}`)).text();
      if (!html.includes('<h3 id="article-i"'))
        throw new Error('Article heading was not rendered on the server');
    },
  });
} finally {
  await new Promise((resolve) => api.close(resolve));
}
