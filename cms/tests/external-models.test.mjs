import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const gateway = await tsImport('../src/external-models/gateway.ts', import.meta.url);
const offchain = await tsImport('../src/external-models/offchain.ts', import.meta.url);

const config = { url: 'http://gateway.test', projectId: 'cms-key', network: 'preview' };
const tx = 'ab'.repeat(32);
const envelope = (data, extra = {}) => ({
  source: 'dbsync', network: 'preview', history: 'verified', freshness: 'current',
  epoch: 1200, slot: 99, block_height: 42, updated_at: '2026-12-18T10:00:00Z', data, ...extra,
});
const respond = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
const code = (error) => error.code;

test('gateway config is all or nothing', () => {
  assert.equal(gateway.gatewayConfig({}), null);
  assert.deepEqual(gateway.gatewayConfig({
    CMS_GATEWAY_URL: 'http://gateway.test', CMS_GATEWAY_PROJECT_ID: 'cms-key', RUNTIME_CONFIG_NETWORK: 'mainnet',
  }), { url: 'http://gateway.test', projectId: 'cms-key', network: 'mainnet' });
  for (const env of [
    { CMS_GATEWAY_URL: 'http://gateway.test' },
    { CMS_GATEWAY_PROJECT_ID: 'cms-key', RUNTIME_CONFIG_NETWORK: 'preview' },
    { CMS_GATEWAY_URL: 'http://gateway.test', CMS_GATEWAY_PROJECT_ID: 'cms-key' },
    { CMS_GATEWAY_URL: 'http://user:pw@gateway.test', CMS_GATEWAY_PROJECT_ID: 'k', RUNTIME_CONFIG_NETWORK: 'preview' },
    { CMS_GATEWAY_URL: 'http://gateway.test/api/v0', CMS_GATEWAY_PROJECT_ID: 'k', RUNTIME_CONFIG_NETWORK: 'preview' },
  ]) assert.throws(() => gateway.gatewayConfig(env), /gateway/i, JSON.stringify(env));
});

test('gateway requests use only the documented paths and parameters', () => {
  const url = (view, params) => gateway.gatewayRequest(config, view, params).href;
  assert.equal(url('proposals', { status: 'voting_open', limit: '50', after: 'c-1' }),
    'http://gateway.test/api/v2/governance/proposals?status=voting_open&limit=50&after=c-1');
  assert.equal(url('proposal-tally', { tx, index: '0' }), `http://gateway.test/api/v2/governance/proposals/${tx}/0/tally`);
  assert.equal(url('proposal-metadata', { tx, index: '3' }), `http://gateway.test/api/v0/governance/proposals/${tx}/3/metadata`);
  assert.equal(url('dreps', { epoch: '1200' }), 'http://gateway.test/api/v2/governance/drep-distribution/1200/dreps');
  assert.equal(url('committee', { epoch: '1200' }), 'http://gateway.test/api/v2/governance/committee?epoch=1200');
  assert.equal(url('tip', {}), 'http://gateway.test/api/v2/governance/tip');
  // Unknown parameters are dropped, never forwarded.
  assert.equal(url('tip', { evil: 'x' }), 'http://gateway.test/api/v2/governance/tip');
  const refused = [
    ['nope', {}], ['proposal-tally', { tx: '../../admin', index: '0' }], ['proposal-tally', { tx, index: '-1' }],
    ['proposal-tally', { tx: `${tx}/x`, index: '0' }], ['dreps', { epoch: 'http://evil.test' }],
    ['stake-history', { stake: 'stake1/../../x' }], ['proposals', { limit: '101' }], ['proposals', { limit: '0' }],
    ['proposals', { after: 'a b' }], ['votes', { voter_role: 'Robert;DROP' }],
  ];
  for (const [view, params] of refused) {
    assert.throws(() => gateway.gatewayRequest(config, view, params), (error) => code(error) === 'bad_request', `${view} ${JSON.stringify(params)}`);
  }
});

test('gateway reads send the CMS key once and return the envelope as is', async () => {
  const calls = [];
  const answer = await gateway.readGateway(config, 'proposals', { limit: '2' }, async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(envelope([{ id: 1 }], { next_cursor: 'next-1' })), { status: 200 });
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.project_id, 'cms-key');
  assert.equal(calls[0].init.redirect, 'error');
  assert.ok(calls[0].init.signal);
  assert.deepEqual(answer, {
    source: 'dbsync', network: 'preview', history: 'verified', freshness: 'current', epoch: 1200, block_height: 42,
    updated_at: '2026-12-18T10:00:00Z', data: [{ id: 1 }], next_cursor: 'next-1',
  });
  const metadata = await gateway.readGateway(config, 'proposal-metadata', { tx, index: '0' }, respond({ json_metadata: {} }));
  assert.equal(metadata.source, 'compat');
  assert.equal(metadata.freshness, 'unknown');
});

test('gateway failures answer 503 and never return data', async () => {
  const failures = [
    respond({}, 500), respond({}, 429), respond(envelope([]), 200).bind(null),
    respond(envelope({}, { network: 'mainnet' })), respond(envelope({}, { freshness: 'maybe' })),
    respond(envelope({}, { epoch: -1 })), respond({ data: {} }),
    respond(envelope([], { next_cursor: 'bad cursor' })),
    async () => new Response('not json', { status: 200 }),
    async () => { throw new DOMException('timed out', 'TimeoutError'); },
  ];
  for (const [i, fetchImpl] of failures.entries()) {
    const view = i === 2 ? 'proposal-tally' : 'proposals';
    const params = view === 'proposal-tally' ? { tx, index: '0' } : {};
    await assert.rejects(gateway.readGateway(config, view, params, fetchImpl),
      (error) => code(error) === 'gateway_unavailable' && error.status === 503, `case ${i}`);
  }
  await assert.rejects(gateway.readGateway(config, 'tip', {}, respond({}, 404)), (error) => error.status === 404);
});

test('off-chain reads are parameterised, allowlisted and paginated', () => {
  const { text, values } = offchain.offchainQuery('proposals', { group: 'catalyst', cycle: 'f14', sort: '-read_at', limit: '10', offset: '20' });
  assert.match(text, /^SELECT .+ FROM budget_upstream_proposal WHERE group_slug = \$1 AND cycle_slug = \$2 ORDER BY read_at DESC LIMIT \$3 OFFSET \$4$/);
  assert.deepEqual(values, ['catalyst', 'f14', 10, 20]);
  const plain = offchain.offchainQuery('sources', {});
  assert.match(plain.text, /LIMIT \$1 OFFSET \$2$/);
  assert.deepEqual(plain.values, [50, 0]);
  assert.doesNotMatch(plain.text, /etags/);
  for (const params of [{ sort: 'payload' }, { sort: 'read_at; DROP TABLE x' }, { limit: '201' }, { limit: '0' }, { offset: '-1' }, { group: '' }]) {
    assert.throws(() => offchain.offchainQuery('proposals', params), (error) => code(error) === 'bad_request', JSON.stringify(params));
  }
  assert.throws(() => offchain.offchainQuery('funding_cycles', {}), (error) => code(error) === 'bad_request');
});

test('off-chain config is all or nothing', () => {
  assert.equal(offchain.offchainConfig({}), null);
  const full = { CMS_EXTERNAL_DB_HOST: 'db', CMS_EXTERNAL_DB_PORT: '5432', CMS_EXTERNAL_DB_NAME: 'app', CMS_EXTERNAL_DB_USER: 'ro', CMS_EXTERNAL_DB_PASSWORD: 'pw' };
  assert.deepEqual(offchain.offchainConfig(full), { host: 'db', port: 5432, database: 'app', user: 'ro', password: 'pw' });
  assert.throws(() => offchain.offchainConfig({ ...full, CMS_EXTERNAL_DB_PASSWORD: '' }), /external database/i);
});

test('no view reads a chain-sync table that remove-chain-sync R6 drops', () => {
  const spec = readFileSync(new URL('../../docs/specs/remove-chain-sync.md', import.meta.url), 'utf8');
  const section = spec.slice(spec.indexOf('### R6.'), spec.indexOf('\n### ', spec.indexOf('### R6.') + 1));
  const dropped = new Set([...section.matchAll(/`([a-z_]+)`/g)].map(([, name]) => name));
  assert.ok(dropped.has('proposals') && dropped.has('dreps'), 'R6 table list parsed');
  for (const table of offchain.offchainTables) {
    assert.ok(table.startsWith('budget_upstream_'), table);
    assert.ok(!dropped.has(table), table);
  }
});

test('an unreachable app database answers 503 without leaking details', async () => {
  const config = { host: '127.0.0.1', port: 1, database: 'app', user: 'ro', password: 'pw' };
  await assert.rejects(offchain.readOffchain(config, 'sources', {}),
    (error) => code(error) === 'external_db_unavailable' && error.status === 503 && !/127\.0\.0\.1|ECONNREFUSED/.test(error.message));
});

test('a missing grant is reported as a permission problem, not an outage', () => {
  const denied = offchain.databaseError(Object.assign(new Error('permission denied for table note'), { code: '42501' }));
  assert.equal(denied.code, 'external_db_denied');
  assert.equal(denied.status, 503);
  assert.match(denied.message, /^Permission denied/);
  assert.equal(offchain.databaseError(new Error('ECONNREFUSED')).code, 'external_db_unavailable');
});
