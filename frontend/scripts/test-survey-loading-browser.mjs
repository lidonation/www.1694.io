import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { surveyStatesFixtureResponse } from './survey-states-fixture.mjs';
import { runProductionCypress } from './run-production-cypress.mjs';

const hash = 'a'.repeat(64);
const detail = `/surveys/${hash}`;
const requests = [];
let revision = 0;
let held = false;
const pending = new Set();
const api = createServer((request, response) => {
  const path = new URL(request.url, 'http://fixture').pathname;
  const json = (body, status = 200) => {
    response.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    response.end(JSON.stringify(body));
  };
  if (path === '/__hold') {
    requests.length = 0;
    revision += 1;
    held = true;
    return json({ revision });
  }
  if (path === '/__release') {
    held = false;
    for (const release of pending) release();
    pending.clear();
    return json({});
  }
  if (path === '/__requests')
    return json(requests.filter((entry) => entry.startsWith(`${detail}/`)));
  requests.push(path);
  if (path.startsWith(`${detail}/`)) {
    const fixture = surveyStatesFixtureResponse(path);
    const send = () => {
      if (!fixture) return json({}, 404);
      const body = structuredClone(fixture.body);
      if (body.data && path.endsWith('/0'))
        body.data.title = `Preview fixture ${revision}`;
      json(body, fixture.status);
    };
    if (held) {
      pending.add(send);
      response.on('close', () => pending.delete(send));
    } else send();
    return;
  }
  if (path === '/surveys')
    return json({
      data: [0, 2, 4].map((survey_index) => ({
        ...surveyStatesFixtureResponse(`${detail}/0`).body.data,
        survey_index,
        title: `Poll ${survey_index}`,
        final: false,
        question_count: 1,
        question_types: [1],
        answers_received: 0,
        answers_counted: 0,
      })),
      next_cursor: null,
    });
  json({}, 404);
});
api.listen(19474, '127.0.0.1');
await once(api, 'listening');
const origin = `http://127.0.0.1:${api.address().port}`;
try {
  await runProductionCypress({
    port: 19475,
    label: 'Survey loading',
    backendUrl: origin,
    env: { NEXT_PUBLIC_BASE_URL_API: origin },
    readyPath: '/en/cardano-governance-surveys',
    specs: [
      'cypress/dev/surveyLoading.cy.ts',
      'cypress/e2e/Surveys/states.cy.ts',
      'cypress/e2e/Surveys/confirmation.cy.ts',
    ],
    verify: async (base) => {
      const route = `/en/cardano-governance-surveys/${hash}`;
      const redirected = await fetch(
        `${base}/en/cardano-governance-surveys/${hash.toUpperCase()}/00`,
        { redirect: 'manual' },
      );
      const html = await redirected.text();
      // An ancestor loading boundary may already have committed a 200 response.
      assert.ok(
        (redirected.status === 308 &&
          redirected.headers.get('location') === `${route}/0`) ||
          (redirected.status === 200 &&
            html.includes(`url=${route}/0`) &&
            html.includes('NEXT_REDIRECT;replace;')),
        'canonical redirect must survive streaming',
      );
      for (const [index, title, status] of [
        [2, 'Survey unavailable', 200],
        [4, 'Survey not found', 404],
      ]) {
        const response = await fetch(`${base}${route}/${index}`);
        assert.equal(response.status, status);
        assert.match(await response.text(), new RegExp(title));
      }
      await fetch(`${origin}/__hold`);
      const response = await fetch(`${base}${route}/0`, {
        signal: AbortSignal.timeout(10_000),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let prefix = '';
      try {
        while (!prefix.includes('data-survey-detail-loading')) {
          const { value, done } = await reader.read();
          assert.ok(
            !done,
            'detail placeholder must arrive before the read resolves',
          );
          prefix += decoder.decode(value, { stream: true });
        }
        assert.ok(!prefix.includes('Preview fixture'));
      } finally {
        await fetch(`${origin}/__release`);
        await reader.cancel();
      }
    },
  });
} finally {
  await new Promise((resolve) => {
    api.close(resolve);
    api.closeAllConnections();
  });
}
