import { createServer } from 'node:http';
import { readFileSync, cpSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const catalogue = JSON.parse(
  readFileSync('../backend/src/funding-groups/data/catalogue.json', 'utf8'),
);
const fixture = JSON.parse(
  readFileSync('cypress/fixtures/cycle-proposal-list.json', 'utf8'),
);
const groups = catalogue.groups.map((g) => ({
  ...g,
  cycles: catalogue.cycles
    .filter((c) => c.groupSlug === g.slug)
    .map((c) => ({ ...c, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((c) => c.groupSlug === g.slug).at(-1)?.slug ?? null,
}));
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://127.0.0.1:19450');
  let body = {};
  if (url.pathname === '/funding-groups') body = groups;
  else if (url.pathname.includes('/cycles/')) {
    const [, , group, , cycle] = url.pathname.split('/');
    body = {
      group: groups.find((g) => g.slug === group),
      cycle: catalogue.cycles.find(
        (c) => c.groupSlug === group && c.slug === cycle,
      ),
    };
  } else if (url.pathname === '/actions-proposals') {
    const p = url.searchParams;
    const group = groups.find((g) => g.slug === p.get('group')) ?? groups[0];
    const cycle =
      group.cycles.find((c) => c.slug === p.get('cycle')) ??
      group.cycles.find((c) => c.slug === group.defaultCycle);
    const corrections = {};
    if (p.has('group') && !groups.some((g) => g.slug === p.get('group')))
      corrections.group = p.get('group');
    if (p.has('cycle') && !group.cycles.some((c) => c.slug === p.get('cycle')))
      corrections.cycle = p.get('cycle');
    body = {
      ...fixture,
      group: group.slug,
      groupName: group.name,
      cycle: cycle?.slug ?? null,
      cycleLabel: cycle?.label ?? null,
      data: cycle ? fixture.data : [],
      recordState: cycle ? 'imported' : 'no-cycle',
      current_page: Number(p.get('page') ?? 1),
      corrections,
      droppedFilters: [...p.keys()].filter(
        (k) =>
          ![
            'group',
            'cycle',
            'search',
            'sort',
            'order',
            'onchain',
            'page',
            ...group.filters.map((f) => f.key),
          ].includes(k),
      ),
    };
  } else if (url.pathname === '/actions-proposals/freshness')
    body = { final: true, stale: false, readAt: '2026-11-19' };
  else if (url.pathname === '/auth/session') {
    res.statusCode = 401;
  } else if (url.pathname === '/epochs/latest/parameters')
    body = { epoch: 594 };
  else if (url.pathname === '/misc/epochs/first')
    body = { no: 0, start_time: 1506203091 };
  res.end(JSON.stringify(body));
});
api.listen(19450, '127.0.0.1');
await once(api, 'listening');
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  env: { ...process.env, PORT: '19451', HOSTNAME: '127.0.0.1' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch('http://127.0.0.1:19451/api/healthz')).ok) break;
    } catch {}
    await delay(200);
  }
  const result = await require('cypress').run({
    browser: process.env.CYPRESS_BROWSER ?? 'electron',
    config: {
      baseUrl: 'http://127.0.0.1:19451',
      retries: 0,
      video: false,
      specPattern: [
        'cypress/e2e/Proposals/groupAndCycle.cy.ts',
        'cypress/e2e/Proposals/cycle-list.cy.ts',
      ],
    },
    expose: { backendUrl: 'http://127.0.0.1:19450' },
  });
  if (result.status === 'failed' || result.totalFailed || !result.totalTests)
    throw new Error('Proposal frame browser checks failed');
  console.log(`Proposal frame browser checks passed: ${result.totalPassed}`);
} finally {
  server.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
}
