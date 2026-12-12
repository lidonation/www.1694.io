import { createServer } from 'node:http';
import { once } from 'node:events';
import { startArchiveFixture } from '../../ci/browser-archive.mjs';

export async function startActionStatesFixture() {
  const upstream = await startArchiveFixture('http://127.0.0.1:19470');
  let state = { status: 200, empty: false, stale: false, delay: 0 };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://127.0.0.1:19471');
    if (
      path.pathname === '/__action-list-fixture' &&
      request.method === 'POST'
    ) {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      state = {
        status: 200,
        empty: false,
        stale: false,
        delay: 0,
        ...JSON.parse(raw),
      };
      response.writeHead(204).end();
      return;
    }
    const snapshot = { ...state };
    if (path.pathname === '/governance-actions') {
      await new Promise((resolve) => setTimeout(resolve, snapshot.delay));
      if (snapshot.status !== 200) {
        response.writeHead(snapshot.status).end('{}');
        return;
      }
    }
    const source = await fetch(upstream.origin + path.pathname + path.search);
    if (path.pathname !== '/governance-actions') {
      response.writeHead(source.status, {
        'Content-Type':
          source.headers.get('content-type') ?? 'application/json',
      });
      response.end(await source.text());
      return;
    }
    const body = await source.json();
    if (snapshot.empty)
      Object.assign(body, { data: [], totalItems: 0, totalPages: 0 });
    Object.assign(body, {
      stale: snapshot.stale,
      epoch: snapshot.stale ? 668 : 670,
      updatedAt: '2026-11-20T00:00:00Z',
    });
    response
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(body));
  });
  try {
    server.listen(19471, '127.0.0.1');
    await once(server, 'listening');
  } catch (error) {
    await upstream.close();
    throw error;
  }
  return {
    origin: 'http://127.0.0.1:19471',
    close: async () => {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await upstream.close();
    },
  };
}
