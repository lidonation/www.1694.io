import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const requests = [];
let outage = false;
const api = createHttpServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/dreps') {
    requests.push({
      url,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    res.statusCode = outage ? 503 : 200;
    res.end(
      JSON.stringify(
        outage
          ? { error: 'unavailable' }
          : {
              data: [
                {
                  view: id,
                  given_name: 'Ada Lovelace',
                  type: 'scripted',
                  active: true,
                  retired: false,
                  voting_power: 1000,
                  live_stake: 1000,
                  delegation_vote_count: 2,
                  governance_vote_count: 1,
                },
              ],
              totalItems: 1,
              currentPage: Number(url.searchParams.get('page') || 1),
              totalPages: 1,
            },
      ),
    );
  } else if (url.pathname === '/api/misc/metrics') {
    res.end(
      JSON.stringify({
        totalRegisteredDReps: 1,
        totalActiveDReps: 1,
        totalVotingPower: 1000,
        totalLiveStake: 1000,
        totalRegisteredStakeAddresses: 2,
        totalProposals: 1,
      }),
    );
  } else {
    res.statusCode = url.pathname === '/api/auth/session' ? 401 : 404;
    res.end('{}');
  }
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const listener = createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const base = `http://127.0.0.1:${port}`;
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL_API: `http://127.0.0.1:${api.address().port}/api`,
  NEXT_PUBLIC_NETWORK_ID: '0',
  NEXT_PUBLIC_NETWORK_MODE: 'preview',
};
const build = spawn('pnpm', ['build'], { stdio: 'inherit', env });
const [buildCode] = await once(build, 'exit');
if (buildCode !== 0) {
  api.close();
  throw new Error('Production build failed');
}
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  detached: true,
  stdio: 'inherit',
  env: { ...env, PORT: String(port), HOSTNAME: '127.0.0.1' },
});

function stop() {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  api.closeAllConnections();
  api.close();
}
process.once('exit', stop);
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
])
  process.once(signal, () => process.exit(code));
async function html(path) {
  const response = await fetch(`${base}${path}`, {
    signal: AbortSignal.timeout(60000),
    headers: { 'User-Agent': 'Google-InspectionTool' },
  });
  assert.equal(response.status, 200);
  const dom = new JSDOM(await response.text());
  dom.window.document
    .querySelectorAll('script')
    .forEach((node) => node.remove());
  return dom;
}
try {
  let ready = false;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Next exited before ready');
    try {
      const response = await fetch(`${base}/api/healthz`, {
        signal: AbortSignal.timeout(5000),
      });
      ready = response.ok;
      await response.body?.cancel();
    } catch {}
    if (ready) break;
    await delay(1000);
  }
  assert.ok(ready, 'Next did not become ready');
  const descriptions = [];
  for (const locale of ['en', 'de']) {
    const dom = await html(`/${locale}/dreps/list`);
    const doc = dom.window.document;
    // Next streams the completed server frame alongside ancestor loading fallbacks.
    const frame = doc.querySelector('[data-directory-frame]');
    assert.ok(frame, 'Directory frame is in HTML, not only a script payload');
    assert.equal(frame.querySelectorAll('h1').length, 1);
    assert.equal(frame.querySelector('h1').textContent, 'DReps');
    assert.ok(doc.body.textContent.includes('Ada Lovelace'));
    assert.ok(doc.querySelector(`a[href="/${locale}/dreps/${id}"]`));
    assert.equal(
      doc.querySelector('link[rel="canonical"]').href,
      `https://www.1694.io/${locale}/dreps/list`,
    );
    assert.ok(doc.title.includes('DReps'));
    descriptions.push(doc.querySelector('meta[name="description"]').content);
    dom.window.close();
  }
  assert.notEqual(...descriptions);
  assert.ok(descriptions[1].includes('Delegierte Vertreter'));
  outage = true;
  const failed = await html('/de/dreps/list');
  assert.ok(
    failed.window.document.body.textContent.includes(
      'Wir konnten die DReps nicht laden',
    ),
  );
  assert.ok(!failed.window.document.body.textContent.includes('Ada Lovelace'));
  failed.window.close();
  outage = false;
  assert.ok(
    requests.every(({ cookie, authorization }) => !cookie && !authorization),
  );
  assert.ok(
    requests.every(
      ({ url }) =>
        url.searchParams.get('page') === '1' &&
        url.searchParams.get('sort') === 'voting_power' &&
        url.searchParams.get('order') === 'desc',
    ),
  );
  console.log(
    'PASS script-stripped public GET: English/German names, profile links, metadata, canonical and honest outage',
  );
  const result = await require('cypress').run({
    configFile: 'cypress.directory.config.ts',
    browser: process.env.CYPRESS_BROWSER || 'electron',
    config: { baseUrl: base, video: false, retries: 0 },
    env: {},
  });
  if (
    result.status === 'failed' ||
    result.totalFailed > 0 ||
    result.totalTests === 0
  )
    throw new Error('Directory browser suite failed');
} finally {
  process.removeListener('exit', stop);
  stop();
}
