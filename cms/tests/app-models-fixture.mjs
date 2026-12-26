// Prints SQL that builds every app table from schema.json, plus rows the access tests read back.
import { readFileSync } from 'node:fs';

const schema = JSON.parse(readFileSync(new URL('../src/app-models/schema.json', import.meta.url), 'utf8'));
const quote = (name) => `"${name}"`;
console.log("CREATE TYPE fixture_enum AS ENUM ('like', 'note');");
for (const [table, { key, columns }] of Object.entries(schema)) {
  const parts = Object.entries(columns).map(([name, type]) => `${quote(name)} ${type === 'enum' ? 'fixture_enum' : type}`);
  if (key.length) parts.push(`PRIMARY KEY (${key.map(quote).join(', ')})`);
  console.log(`CREATE TABLE ${quote(table)} (${parts.join(', ')});`);
}
console.log(`
INSERT INTO budget_upstream_source (group_slug, cycle_slug, ballot_id, last_success_at) VALUES ('catalyst', 'f14', 'b-1', now());
INSERT INTO entities (id, slug, kind) VALUES ('e-1', 'first-entity', 'company'), ('e-2', 'second_entity', 'company'), ('e/3', 'third', 'person');
INSERT INTO entity_groups (entity_id, group_slug) VALUES ('e-1', 'catalyst/f14');
INSERT INTO note (id, title, content, visibility, tag, "createdAt") VALUES (7, 'private-title', 'private-text', 'myself', 'budget', '2026-01-02 03:04:05');
INSERT INTO reaction (id, type, voter) VALUES (1, 'like', 'stake_test1'), (2, 'note', 'stake_test1'), (10, 'note', 'stake_test1');
INSERT INTO upload_event (id, stake_key, created_at) SELECT n, 'stake_test1', now() FROM generate_series(1, 1001) n;
INSERT INTO ai_provider_connection (owner, provider, sealed_key) VALUES ('stake_test1', 'anthropic', 'sealed-secret');
INSERT INTO voting_center_note_quota (kind, actor) VALUES ('note', 'drep1');
INSERT INTO funding_cycles (group_slug, slug, start_date) VALUES ('catalyst', 'f14', '2026-03-01');`);
