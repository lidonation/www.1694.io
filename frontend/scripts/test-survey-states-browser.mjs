import { once } from 'node:events';
import { createServer } from 'node:http';
import { runProductionCypress } from './run-production-cypress.mjs';

const hash = 'a'.repeat(64);
const path = `/surveys/${hash}`;
const api = createServer((request, response) => {
  const url = request.url;
  if (url === `${path}/1/presentation`)
    return response
      .setHeader('content-type', 'application/json')
      .end(JSON.stringify({ status: 'mismatch', document: null }));
  if (url === `${path}/0` || url === `${path}/1` || url === `${path}/3`) {
    const external = url.endsWith('/1');
    const answerFixture = url.endsWith('/3');
    const data = {
      tx_hash: hash,
      survey_index: Number(url.at(-1)),
      spec_version: 5,
      valid: true,
      source: 'cip179',
      status: 'open',
      title: 'Preview fixture',
      end_epoch: 614,
      closes_at: null,
      cancellation: null,
      owner: null,
      eligible_roles: [3],
      submission_mode: 0,
      linked_actions: [],
      content_anchor: external
        ? { url: 'https://survey.example/content', hash }
        : null,
      questions: answerFixture
        ? [
            {
              question_index: 0,
              type_tag: 3,
              required: true,
              prompt: 'Rank the options',
              option_count: 2,
              options: ['First', 'Second'],
              spec: { minRanked: 1, maxRanked: 2 },
            },
          ]
        : [
            {
              question_index: 0,
              type_tag: 1,
              required: true,
              prompt: external ? '' : 'Should we continue?',
              option_count: 2,
              options: external ? null : ['Yes', 'No'],
            },
          ],
    };
    return response
      .setHeader('content-type', 'application/json')
      .end(JSON.stringify({ epoch: 613, data }));
  }
  response.writeHead(url === `${path}/2` ? 503 : 404).end();
});
// Match the API origin baked into the production fixture build.
api.listen(8000, '127.0.0.1');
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
