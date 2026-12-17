import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

test('the admin inventory accounts for every control without projecting environment names or values', async () => {
  const { controls, excluded } = await read('../../docs/implementation/app-settings-inventory.json');
  const inventory = await read('../src/app-settings-inventory.json');
  assert.deepEqual(inventory, [...controls, ...excluded].map((entry) => ({
    id: entry.id,
    owner: entry.owner,
    scope: entry.scope ?? 'Deployment or tooling',
    status: entry.disposition ?? 'excluded',
    reason: entry.decision,
  })));
});
