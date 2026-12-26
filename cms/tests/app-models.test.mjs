import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const { appModels, chainTables, groups, migrationTables } = await tsImport('../src/app-models/registry.ts', import.meta.url);
const { countQuery, documentId, selectQuery } = await tsImport('../src/app-models/query.ts', import.meta.url);
const schema = JSON.parse(readFileSync(new URL('../src/app-models/schema.json', import.meta.url), 'utf8'));
const model = (table) => appModels.find((entry) => entry.table === table);

test('every app table is a model, a chain table or migration bookkeeping, exactly once', () => {
  const listed = [...appModels.map(({ table }) => table), ...chainTables, ...migrationTables];
  assert.deepEqual([...listed].sort(), Object.keys(schema).sort());
});

test('the chain tables are the ones remove-chain-sync drops', () => {
  const spec = readFileSync(new URL('../../docs/specs/remove-chain-sync.md', import.meta.url), 'utf8');
  const section = spec.slice(spec.indexOf('### R6.'), spec.indexOf('`cardano_request_budget` stays'));
  const dropped = [...section.matchAll(/`([a-z_]+)`/g)].map(([, name]) => name).filter((name) => name in schema);
  assert.deepEqual([...chainTables].sort(), dropped.sort());
});

test('columns that look secret are withheld', () => {
  const secret = /token|secret|sealed|nonce|witness|encrypted|unsigned_tx|email$|chat_id|session_hash|private|password|(?:stop|verify|state|code|key|address)_hash/i;
  const exposed = appModels.flatMap(({ table, columns }) => columns.filter(({ name }) => secret.test(name)).map(({ name }) => `${table}.${name}`));
  assert.deepEqual(exposed, ['entity_claims.token_expires_at']);
  assert.ok(!model('note').columns.some(({ name }) => ['title', 'content'].includes(name)));
  for (const listings of Object.values(groups)) for (const table of Object.keys(listings))
    assert.ok(model(table).columns.length, `${table} exposes no columns`);
});

test('text the app keeps between a person and the reviewer is withheld', () => {
  const withheld = {
    entity_claims: ['role', 'published_code_url', 'note', 'reason', 'end_reason'],
    entity_detail_changes: ['new_value', 'reason'],
    entity_disputes: ['text', 'outcome'],
    entity_dispute_reviews: ['outcome'],
    entity_logos: ['object_key'],
    entity_review_audit: ['reason'],
    entity_tie_requests: ['statement'],
    entity_wallet_link_attempts: ['metadata'], // repeats the nonce
  };
  for (const [table, columns] of Object.entries(withheld)) for (const column of columns) {
    assert.ok(column in schema[table].columns, `${table}.${column} no longer exists`);
    assert.ok(!model(table).columns.some(({ name }) => name === column), `${table}.${column} is exposed`);
  }
});

test('queries bind values and refuse unknown fields and operators', () => {
  const list = selectQuery(model('entities'), { where: { and: [{ slug: { like: "x'; DROP" } }, { kind: { in: ['a', 'b'] } }] }, sort: '-slug', limit: 10, offset: 20 });
  assert.ok(!list.text.includes('DROP'));
  assert.ok(list.values.includes("%x'; DROP%"));
  assert.match(list.text, /ORDER BY t\."slug" DESC NULLS LAST, t\."id"/);
  for (const where of [{ 'slug" --': { equals: 'x' } }, { slug: { near: 'x' } }])
    assert.throws(() => selectQuery(model('entities'), { where }), (error) => error.status === 400);
  assert.throws(() => selectQuery(model('entities'), { sort: 'missing' }), (error) => error.status === 400);
  assert.throws(() => countQuery(model('ai_provider_connection'), { sealed_key: { exists: true } }), (error) => error.status === 400);
});

test('rows are found and sorted by their key in its own type', () => {
  const open = selectQuery(model('note'), { where: { id: { equals: '7' } }, sort: '-id' });
  assert.match(open.text, /WHERE .*t\."id" = \$1::int4.* ORDER BY t\."id" DESC, t\."id"$/);
  const composite = selectQuery(model('entity_groups'), { where: { id: { equals: documentId(['e-1', 'catalyst']) } } });
  assert.match(composite.text, /t\."entity_id" = \$1::text AND t\."group_slug" = \$2::text/);
  assert.match(selectQuery(model('voting_center_note_quota'), { where: { id: { equals: documentId(['(0,1)']) } } }).text, /t\."ctid" = \$1::tid/);
});

test('document ids are URL-safe', () => {
  assert.equal(documentId(['e-1']), 'e-1');
  for (const parts of [['e/3'], ['a', 'b'], ['(0,1)']]) assert.match(documentId(parts), /^~[\w-]+$/);
});
