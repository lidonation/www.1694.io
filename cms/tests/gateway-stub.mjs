// A stand-in Cardano gateway for tests/verify.sh: answers the tip with a valid
// preview envelope, refuses a wrong project_id, and fails proposals with 503.
import { createServer } from 'node:http';

const [port, projectId] = process.argv.slice(2);
const send = (response, status, body) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));

createServer((request, response) => {
  if (request.headers.project_id !== projectId) return send(response, 403, { status_code: 403 });
  const { pathname } = new URL(request.url, 'http://stub');
  if (pathname === '/api/v2/governance/tip') {
    return send(response, 200, {
      source: 'dbsync', network: 'preview', history: 'verified', freshness: 'current',
      epoch: 1200, slot: 99, block_height: 42, updated_at: '2026-12-18T10:00:00Z', data: { epoch: 1200 },
    });
  }
  if (pathname === '/api/v2/governance/proposals') return send(response, 503, { status_code: 503 });
  return send(response, 404, { status_code: 404 });
}).listen(Number(port), '127.0.0.1');
