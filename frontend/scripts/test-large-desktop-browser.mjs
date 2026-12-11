import { createServer } from 'node:http';
import { once } from 'node:events';
import { votesPage, VOTES_DREP } from '../src/tests/fixtures/votes.ts';
import {
  timelineFixturePage,
  timelineFiguresFixture,
} from '../src/tests/fixtures/timeline.ts';

const api = createServer((request, response) => {
  response.setHeader(
    'Access-Control-Allow-Origin',
    request.headers.origin || '*',
  );
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  response.setHeader('Access-Control-Allow-Headers', '*');
  response.setHeader('Content-Type', 'application/json');
  if (request.method === 'OPTIONS') return response.end();
  const url = new URL(request.url, 'http://localhost');
  let value;
  if (url.pathname.endsWith('/misc/activity'))
    value = {
      items: [],
      nextCursor: null,
      prevCursor: null,
      relocated: false,
      count: 0,
      updatedGroups: [],
      headCursor: null,
    };
  else if (url.pathname.endsWith('/voter'))
    value = {
      view: VOTES_DREP,
      type: 'drep',
      active: true,
      retired: false,
      drep_name: 'Ada Lovelace',
      voting_power: '1000',
      live_stake: '1100',
      metadata: {
        json_metadata: {
          body: {
            givenName: 'Ada Lovelace',
            objectives: 'A bounded public statement.',
          },
        },
      },
    };
  else if (url.pathname.endsWith('/gov-actions-votes')) value = votesPage();
  else if (url.pathname.endsWith('/activity/figures'))
    value = timelineFiguresFixture;
  else if (url.pathname.endsWith('/activity')) value = timelineFixturePage();
  else if (url.pathname.endsWith('/epochs/latest/parameters'))
    value = { epoch: 594 };
  else if (url.pathname.endsWith('/misc/epochs/first'))
    value = { no: 0, start_time: 1506203091 };
  else {
    response.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
    value = {};
  }
  response.end(JSON.stringify(value));
});
api.listen(0, '127.0.0.1');
await once(api, 'listening');
process.env.NEXT_PUBLIC_BASE_URL_API = `http://127.0.0.1:${api.address().port}/api`;
process.env.DEV_BROWSER_WIDTH ??= '1920';
process.env.NEXT_PUBLIC_NETWORK_ID = '0';
process.env.NEXT_PUBLIC_NETWORK_MODE = 'preview';
process.env.DEV_BROWSER_PATH = '/en/dev/large-desktop';
process.env.DEV_BROWSER_SPEC = 'cypress/dev/largeDesktop*.cy.ts';
try {
  await import('./test-feedback-browser.mjs');
} finally {
  api.closeAllConnections();
  api.close();
}
