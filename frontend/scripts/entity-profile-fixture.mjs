import { createServer } from 'node:http';
import { once } from 'node:events';
import { entityProfileData } from './entity-profile-data.mjs';
import { startArchiveFixture } from '../../ci/browser-archive.mjs';

/**
 * The entity API the profile reads (#504), on a loopback port: kijani-labs is
 * the profile, kijani-managed its claimed copy with links in force, old-kijani
 * a retired alias, broken a failed read, anything else unknown. Every other path goes to the shared archive fixture, so "View the
 * action" opens a real governance action page.
 */
export async function startEntityProfileFixture({
  port = 19460,
  archivePort = 19463,
  directoryPassthrough = false,
} = {}) {
  const archive = await startArchiveFixture(`http://127.0.0.1:${archivePort}`);
  const { profile, managed, record, work } = entityProfileData();
  const json = (response, status, body) =>
    response
      .writeHead(status, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(body));
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    if (url.pathname === `/entities/${profile.slug}/record`)
      return json(response, 200, record);
    if (url.pathname === `/entities/${profile.slug}/body-of-work`)
      return json(response, 200, work);
    const entity = /^\/entities\/([^/]+)$/.exec(url.pathname);
    if (url.pathname === '/entities' && !directoryPassthrough)
      return json(response, 200, {
        data: [{ slug: profile.slug }],
        totalPages: 1,
      });
    // The directory's own fixture answers for its network view.
    const isNetwork = directoryPassthrough && entity?.[1] === 'network';
    if (entity && !isNetwork) {
      if (entity[1] === profile.slug) return json(response, 200, profile);
      if (entity[1] === managed.slug) return json(response, 200, managed);
      if (entity[1] === 'old-kijani')
        return json(response, 200, { slug: profile.slug, redirected: true });
      if (entity[1] === 'broken') return json(response, 500, {});
      return json(response, 404, { message: 'Not found' });
    }
    const upstream = await fetch(archive.origin + url.pathname + url.search, {
      method: request.method,
      body: request.method === 'POST' ? request : undefined,
      duplex: 'half',
      headers: {
        'Content-Type': request.headers['content-type'] ?? 'application/json',
      },
    });
    response.writeHead(upstream.status, {
      'Content-Type':
        upstream.headers.get('content-type') ?? 'application/json',
    });
    response.end(await upstream.text());
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${port}`,
    close: async () => {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      await archive.close();
    },
  };
}

export { managedEntityProfile } from './entity-profile-data.mjs';
