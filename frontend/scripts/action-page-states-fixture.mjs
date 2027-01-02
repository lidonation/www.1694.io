import { createServer } from 'node:http';
import { once } from 'node:events';
import { startArchiveFixture } from '../../ci/browser-archive.mjs';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../cypress/fixtures/governance-action-route.json',
      import.meta.url,
    ),
  ),
);
const proposal = JSON.parse(
  readFileSync(
    new URL('../cypress/fixtures/proposal-detail.json', import.meta.url),
  ),
);
export async function startActionPageStatesFixture() {
  const upstream = await startArchiveFixture(
    `http://127.0.0.1:${process.env.GOVERNANCE_ACTION_FIXTURE_PORT ?? 19460}`,
  );
  const port = Number(process.env.GOVERNANCE_ACTION_STATE_PORT ?? 19462);
  let state = { status: 200, stale: false, delay: 0 };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, `http://127.0.0.1:${port}`);
    if (
      path.pathname === '/__action-page-fixture' &&
      request.method === 'POST'
    ) {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      try {
        state = { status: 200, stale: false, delay: 0, ...JSON.parse(raw) };
        // The upstream holds the long text and its votes.
        await fetch(upstream.origin + path.pathname, {
          method: 'POST',
          body: JSON.stringify({ longText: state.longText === true }),
        });
      } catch {
        // A malformed control body must not crash the shared fixture server.
        response.writeHead(400).end();
        return;
      }
      response.writeHead(204).end();
      return;
    }
    if (request.method === 'GET' && path.pathname === '/actions-proposals/20') {
      response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(proposal));
      return;
    }
    const snapshot = { ...state };
    const action = path.pathname === `/governance-actions/${fixture.record.id}`;
    if (action) {
      await new Promise((resolve) => setTimeout(resolve, snapshot.delay));
      if (snapshot.status !== 200) {
        response
          .writeHead(snapshot.status, { 'Content-Type': 'application/json' })
          .end('{}');
        return;
      }
    }
    const source = await fetch(upstream.origin + path.pathname + path.search, {
      method: request.method,
      body: request.method === 'POST' ? request : undefined,
      duplex: 'half',
      headers: {
        'Content-Type': request.headers['content-type'] ?? 'application/json',
      },
    });
    response.writeHead(source.status, {
      'Content-Type': source.headers.get('content-type') ?? 'application/json',
    });
    if (action && source.ok) {
      const body = await source.json();
      Object.assign(body, {
        stale: snapshot.stale,
        epoch: snapshot.stale === false ? 670 : 668,
      });
      response.end(JSON.stringify(body));
    } else response.end(await source.text());
  });
  try {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
  } catch (error) {
    await upstream.close();
    throw error;
  }
  return {
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await upstream.close();
    },
  };
}
