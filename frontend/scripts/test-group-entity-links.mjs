import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { mboDetailFixture } from './mbo-detail-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

// Deliberately paired test-only records; no production catalogue is changed.
const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const groups = read('../cypress/fixtures/mbo-groups.json');
const entity = read('../cypress/fixtures/entity-profile.json');
entity.slug = 'intersect';
entity.identity.name.value = 'Intersect';
entity.identity.description = {
  value: 'Entity-only organisation biography.',
  source: 'public_record',
  recordedOn: '2026-12-02',
};
entity.alsoOn1694 = {
  groups: [{ slug: 'intersect', name: 'Intersect' }],
  dreps: [],
};
delete entity.proposals;
delete entity.funds;
const detail = mboDetailFixture('intersect');
const {
  logo: _logo,
  description: _description,
  officialSite: _site,
  ...identity
} = detail.identity;
detail.identity = {
  ...identity,
  variant: 'entity-linked',
  entity: {
    slug: 'intersect',
    href: '/cardano-treasury-funded-entities/intersect',
  },
};
// Keep this journey independent of the cycle figures API, tested in its own suite.
detail.process = {
  status: 'read-failed',
  message: 'Not in this fixture.',
  retryable: true,
};
const responses = new Map([
  ['/funding-groups', groups],
  ['/funding-groups/intersect', detail],
  ['/entities/intersect', entity],
]);
const api = createServer((request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  const value = request.method === 'GET' ? responses.get(path) : undefined;
  response.writeHead(value ? 200 : 404, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  response.end(JSON.stringify(value ?? {}));
});
api.listen(19488, '127.0.0.1');
await once(api, 'listening');
try {
  await runProductionCypress({
    port: 19489,
    label: 'Group/entity handoff',
    backendUrl: 'http://127.0.0.1:19488',
    env: { NEXT_PUBLIC_BASE_URL_API: 'http://127.0.0.1:19488' },
    readyPath: '/en/cardano-mbos-groups/intersect',
    specs: ['cypress/dev/groupEntityLinks.cy.ts'],
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
