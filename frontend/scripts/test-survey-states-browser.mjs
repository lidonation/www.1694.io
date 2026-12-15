import { once } from 'node:events';
import { createServer } from 'node:http';
import { runProductionCypress } from './run-production-cypress.mjs';
import { surveyStatesFixtureResponse } from './survey-states-fixture.mjs';

const hash = 'a'.repeat(64);
const api = createServer((request, response) => {
  const fixture =
    request.method === 'GET' &&
    surveyStatesFixtureResponse(
      new URL(request.url, 'http://fixture').pathname,
    );
  if (!fixture) return response.writeHead(404).end();
  response.writeHead(fixture.status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(fixture.body));
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
try {
  const origin = `http://127.0.0.1:${api.address().port}`;
  await runProductionCypress({
    port: 19473,
    specs: ['cypress/e2e/Surveys/states.cy.ts'],
    label: 'Survey detail states',
    backendUrl: origin,
    env: { NEXT_PUBLIC_BASE_URL_API: origin },
    readyPath: `/en/cardano-governance-surveys/${hash}/0`,
  });
} finally {
  await new Promise((resolve) => api.close(resolve));
}
