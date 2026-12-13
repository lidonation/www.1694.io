import { createServer } from 'node:http';
import { once } from 'node:events';
import { createEntityEditFixture } from './entity-edit-fixture.mjs';
import { startEntityProfileFixture } from './entity-profile-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

/**
 * The details API of #514 with state, in front of the profile fixture: a
 * claimed kijani-labs managed by the session, immediate description and links,
 * a name, logo or website held until a reviewer approves it, and the reviewer
 * queue. The public profile is re-read from this state on every request, so a
 * server-rendered page shows what the API would publish.
 */
async function startEditDetailsFixture({ port, profilePort, archivePort }) {
  const base = await startEntityProfileFixture({
    port: profilePort,
    archivePort,
  });
  const handle = createEntityEditFixture(true);
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    if (await handle(request, response, url)) return;
    const upstream = await fetch(base.origin + url.pathname + url.search, {
      method: request.method,
      headers: { Accept: 'application/json' },
    });
    response.writeHead(upstream.status, {
      'Content-Type':
        upstream.headers.get('content-type') ?? 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    response.end(Buffer.from(await upstream.arrayBuffer()));
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      server.close();
      await base.close();
    },
  };
}

const api = await startEditDetailsFixture({
  port: 19680,
  profilePort: 19682,
  archivePort: 19683,
});
try {
  await runProductionCypress({
    port: 19681,
    label: 'Entity edit details',
    backendUrl: api.origin,
    env: { NEXT_PUBLIC_BASE_URL_API: api.origin },
    readyPath: '/en/cardano-treasury-funded-entities/kijani-labs/edit',
    specs: ['cypress/e2e/Entities/editDetails.cy.ts'],
  });
} finally {
  await api.close();
}
