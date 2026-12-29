import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  clientAddress,
  exitCode,
  loadPath,
  platformChecks,
  previewOrigin,
  run,
  runChecks,
  siteChecks,
  summarize,
} from './load-test.mjs';

const results = (checks) => checks.map(({ result }) => result);

test('only Preview can be loaded', () => {
  for (const url of [
    'https://preview.1694.io',
    'https://preview-api.1694.io',
    'http://www-1694-public-api-service.voltaire-preview.svc.cluster.local',
  ])
    assert.equal(previewOrigin(url), url);
  for (const url of [
    'https://www.1694.io',
    'https://api.1694.io',
    'http://www-1694-public-api-service.voltaire.svc',
    'https://api.1694.io/preview',
  ])
    assert.throws(() => previewOrigin(url), /not Preview/);
});

test('each client has an address of its own, inside the range for load tests', () => {
  const addresses = Array.from({ length: 100_000 }, (_, n) => clientAddress(n));
  assert.equal(new Set(addresses).size, addresses.length);
  for (const address of addresses)
    assert.match(address, /^198\.1[89]\.\d{1,3}\.\d{1,3}$/);
});

test('a minute of load asks for far more pages than the cache can answer', () => {
  const ids = (name, length) => Array.from({ length }, (_, i) => `${name}${i}`);
  const records = {
    actions: ids('action', 60),
    dreps: ids('drep', 300),
    entities: ids('entity', 80),
    epoch: 1200,
  };
  const paths = Array.from({ length: 300 * 60 }, (_, n) =>
    loadPath(n, records),
  );
  assert.ok(
    new Set(paths).size > 10_000,
    `${new Set(paths).size} different paths`,
  );
  assert.equal(
    loadPath(4, { ...records, actions: ['ab#0'] }),
    '/v1/governance-actions/ab%230',
  );
});

test('the load asks only for what /v1 offers, so no request ends as a cheap 400', () => {
  const { paths } = JSON.parse(
    readFileSync(
      new URL('../../backend/src/public-api/openapi.json', import.meta.url),
    ),
  );
  const records = {
    actions: ['action'],
    dreps: ['drep'],
    entities: ['entity'],
    epoch: 150,
  };
  const names = { action: '{id}', drep: '{id}', entity: '{slug}' };
  for (let n = 0; n < 300 * 900; n += 7) {
    const url = new URL(loadPath(n, records), 'http://localhost');
    const route = url.pathname.replace(
      /(?<=\/)(action|drep|entity)(?=\/|$)/,
      (id) => names[id],
    );
    assert.ok(paths[route], route);
    for (const [name, value] of url.searchParams) {
      const { schema } = paths[route].get.parameters.find(
        (one) => one.name === name,
      );
      assert.ok(
        value >= (schema.minimum ?? 0) && value <= schema.maximum,
        `${url}: ${name}`,
      );
    }
    const { from = 0, to = 0 } = Object.fromEntries(url.searchParams);
    assert.ok(Number(from) <= Number(to), String(url));
  }
});

test('p95 may grow by 20% or 100 ms, whichever is greater', () => {
  const at = (p95, errorShare = 0) => ({ requests: 100, p95, errorShare });
  const p95 = (before, during) =>
    siteChecks('pages', at(before), at(during))[0].result;
  assert.deepEqual([p95(200, 300), p95(200, 301)], ['PASS', 'FAIL']);
  assert.deepEqual([p95(1000, 1200), p95(1000, 1201)], ['PASS', 'FAIL']);
  assert.deepEqual(results(siteChecks('pages', at(200), at(200, 0.005))), [
    'PASS',
    'FAIL',
  ]);
  assert.deepEqual(results(siteChecks('pages', summarize([]), at(1))), [
    'NOT MEASURED',
  ]);
});

test('a timeout and any answer but 200 count as errors', () => {
  const { errorShare } = summarize(
    [200, 503, 0, 302].map((status) => ({ status, ms: 1 })),
  );
  assert.equal(errorShare, 0.75);
});

const PLATFORM = {
  connections: 0.5,
  poolerClients: 0.2,
  redis: { before: 100, during: 105 },
  gatewayErrors: { before: 0, during: 0 },
};

test('a figure that Prometheus did not give is never a pass', () => {
  assert.deepEqual(results(platformChecks(PLATFORM)), [
    'PASS',
    'PASS',
    'PASS',
    'PASS',
  ]);
  const none = { before: NaN, during: NaN };
  assert.deepEqual(
    results(
      platformChecks({
        connections: NaN,
        poolerClients: NaN,
        redis: none,
        gatewayErrors: none,
      }),
    ),
    Array(4).fill('NOT MEASURED'),
  );
  assert.deepEqual(
    results(
      platformChecks({
        connections: 0.95,
        poolerClients: 1,
        redis: { before: 100, during: 120 },
        gatewayErrors: { before: 0, during: 0.02 },
      }),
    ),
    Array(4).fill('FAIL'),
  );
});

test('a run without an overload gives no verdict, and a slow site always fails', () => {
  const siteBefore = { requests: 100, errorShare: 0 };
  const of = (codes, sentRate = 300) =>
    runChecks({ rate: 300, sentRate, codes, siteBefore, delayMs: 5 });
  const [pass, fail, unknown] = ['PASS', 'FAIL', 'NOT MEASURED'].map(
    (result) => ({ result }),
  );
  assert.equal(exitCode(of({ 200: 500, 503: 500 }), [pass]), 0);
  assert.equal(exitCode(of({ 200: 500, 503: 500 }), [pass, unknown]), 2);
  assert.equal(exitCode(of({ 200: 1000 }), [pass]), 2, 'never overloaded');
  assert.equal(
    exitCode(of({ 200: 500, 503: 500 }, 200), [pass]),
    2,
    'sent too slowly',
  );
  assert.equal(exitCode(of({ 0: 1000 }), [pass]), 2, 'no pod answered');
  assert.equal(
    exitCode(of({ 429: 500, 503: 500 }), [pass]),
    2,
    'refused by the client limit',
  );
  assert.equal(exitCode(of({ 404: 900, 503: 100 }), [pass]), 2, 'switched off');
  assert.equal(exitCode(of({ 200: 1000 }), [fail]), 1);
});

/** Answers for the API, the site and Prometheus at once. */
async function standIn(
  t,
  { apiCode = (n) => (n % 2 ? 503 : 200), site = 200, value = '0.01' } = {},
) {
  const seen = { addresses: new Set(), paths: new Set(), queries: [], load: 0 };
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const json = (status, body) =>
      res
        .writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify(body));
    if (pathname === '/api/v1/query') {
      seen.queries.push(searchParams.get('query'));
      json(200, { data: { result: [{ value: [0, value] }] } });
    } else if (pathname.startsWith('/v1')) {
      const reading =
        Number(req.headers['x-forwarded-for'].split('.')[1]) === 19;
      if (!reading) {
        seen.addresses.add(req.headers['x-forwarded-for']);
        seen.paths.add(req.url);
      }
      json(reading ? 200 : apiCode(seen.load++), {
        data: [{ id: 'one', slug: 'one' }],
        page: { totalPages: 1 },
        freshness: { epoch: 600 },
      });
    } else json(site, {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { seen, origin: `http://127.0.0.1:${server.address().port}` };
}

const short = (origin, more) => ({
  api: origin,
  site: origin,
  'site-api': origin,
  prometheus: '',
  namespace: 'voltaire-preview',
  rate: '200',
  seconds: '1',
  'baseline-seconds': '1',
  clients: '50',
  'site-rate': '20',
  ...more,
});

test('a run sends the load from many addresses and reports each minute', async (t) => {
  const { seen, origin } = await standIn(t);
  let report = '';
  const code = await run(short(origin), (text) => (report += text));
  assert.notEqual(code, 0, 'without Prometheus nothing can pass');
  assert.equal(seen.load, 200);
  assert.equal(seen.addresses.size, 50);
  assert.ok(seen.paths.size > 100);
  assert.match(report, /database connections \| NOT MEASURED/);
  assert.match(report, /- 1: \{"200":100,"503":100\}/);
});

test('a site that fails during the load fails the run', async (t) => {
  const { origin } = await standIn(t, { site: 503 });
  assert.equal(await run(short(origin), () => {}), 1);
});

test('nothing is sent when /v1 is off', async (t) => {
  const server = createServer((_req, res) => res.writeHead(404).end('{}'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  await assert.rejects(
    run(short(`http://127.0.0.1:${server.address().port}`), () => {}),
    /Is the public-api setting on/,
  );
});
