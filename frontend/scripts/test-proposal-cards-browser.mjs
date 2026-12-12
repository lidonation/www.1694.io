import { createServer } from 'node:http';
import { once } from 'node:events';

const id = `${'a'.repeat(64)}#0`;
const value = { availability: 'measured', value: 100, unit: 'ADA' };
let sourceReads = 0;
let invalidPollReads = 0;
const api = createServer((request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Content-Type', 'application/json');
  if (path.includes('/actions-proposals/NaN')) invalidPollReads++;
  if (path === `/actions-proposals/records/${encodeURIComponent(id)}`) {
    sourceReads++;
    response.end(
      JSON.stringify({
        record: {
          id,
          title: 'Source-backed proposal opened',
          kind: 'proposal',
          sources: [],
          group: { slug: 'intersect', name: 'Intersect' },
          cycle: { slug: 'sample', label: 'Sample cycle', state: 'closed' },
          requested: value,
          awarded: value,
          paid: {
            availability: 'not published',
            reason: 'No payments published',
          },
        },
      }),
    );
  } else response.writeHead(404).end('{}');
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const port = api.address().port;
try {
  Object.assign(process.env, {
    NEXT_PUBLIC_NETWORK_ID: '0',
    NEXT_PUBLIC_NETWORK_MODE: 'preview',
    NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${port}`,
    DEV_BROWSER_PATH: '/en/dev/proposal-cards',
    DEV_BROWSER_SPEC: 'cypress/dev/proposalCards.cy.ts',
  });
  await import('./test-feedback-browser.mjs');
  if (!sourceReads || invalidPollReads)
    throw new Error(
      `Unexpected API reads: source=${sourceReads}, invalid poll=${invalidPollReads}`,
    );
  console.log(
    'Proposal navigation read the source record without an invalid numeric poll request.',
  );
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
