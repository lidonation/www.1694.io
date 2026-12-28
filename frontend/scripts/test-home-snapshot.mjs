import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { homeActivityFixture } from '../src/tests/fixtures/homeActivity.ts';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const temp = mkdtempSync(join(tmpdir(), 'home-snapshot-'));
const useRuntimeEnv = process.env.HOME_SNAPSHOT_RUNTIME_ENV === '1';
const apiUrl = 'http://127.0.0.1:19460/api';
const apiPlaceholder = '__NEXT_PUBLIC_BASE_URL_API__';
const children = [];
const requests = [];
let mode = 'fresh';
let gate;
let unavailablePanel;
let count = 812;
let socket;
const metrics = JSON.parse(
  readFileSync('cypress/fixtures/governance-outlook.json', 'utf8'),
);
const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!path.includes('/misc/metrics') && !path.includes('/misc/activity')) {
    // The API's answer to a visitor who sends no session cookie.
    const signedOut = /\/auth\/(governance\/)?session$/.test(path);
    res.statusCode = signedOut ? 204 : 404;
    return res.end('{}');
  }
  requests.push({
    path,
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
  });
  const currentMode = mode;
  const panel = path.endsWith('/metrics') ? 'metrics' : 'activity';
  const unavailable = currentMode === 'down' || panel === unavailablePanel;
  const body =
    panel === 'metrics'
      ? {
          ...metrics,
          totalActiveDReps: count,
          updatedAt:
            currentMode === 'stale'
              ? '2020-01-01T00:00:00Z'
              : new Date(Date.now() - 1000).toISOString(),
          ...(currentMode === 'partial'
            ? {
                liveProposals: null,
                treasury: { balance: null, withdrawn: null, epoch: null },
              }
            : {}),
          privateAccount: 'PRIVATE_SENTINEL',
        }
      : { ...homeActivityFixture, privateAccount: 'PRIVATE_SENTINEL' };
  const respond = () => {
    if (unavailable) {
      res.statusCode = 503;
      res.end('{}');
    } else res.end(JSON.stringify(body));
  };
  if (gate?.panels.includes(panel)) void gate.promise.then(respond);
  else setTimeout(respond, 150);
});
async function ready(url) {
  for (let n = 0; n < 120; n++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`Not ready: ${url}`);
}
// Runtime mode proves startup configuration only if the build kept the token.
function hasApiPlaceholder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).some(
    (entry) =>
      entry.isFile() &&
      readFileSync(join(entry.parentPath, entry.name), 'utf8').includes(
        apiPlaceholder,
      ),
  );
}
function start(root, port) {
  const standalone = join(temp, String(port));
  cpSync(join(root, '.next/standalone'), standalone, {
    recursive: true,
    verbatimSymlinks: true,
  });
  cpSync(join(root, 'public'), join(standalone, 'public'), { recursive: true });
  cpSync(join(root, '.next/static'), join(standalone, '.next/static'), {
    recursive: true,
  });
  if (useRuntimeEnv)
    assert.ok(
      hasApiPlaceholder(join(standalone, '.next/server')),
      `${root} was not built with NEXT_PUBLIC_BASE_URL_API=${apiPlaceholder}`,
    );
  const server = join(standalone, 'server.js');
  // The image runs the entrypoint through its /bin/sh shebang, not bash.
  const child = spawn(
    useRuntimeEnv ? 'sh' : process.execPath,
    useRuntimeEnv
      ? [join(root, 'scripts/entrypoint.sh'), process.execPath, server]
      : [server],
    {
      cwd: standalone,
      env: {
        ...process.env,
        APP_ROOT: join(standalone, '.next'),
        HOSTNAME: '127.0.0.1',
        PORT: String(port),
        NEXT_PUBLIC_BASE_URL_API: apiUrl,
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  children.push(child);
  child.on('error', (error) => {
    throw error;
  });
}
try {
  api.listen(19460, '127.0.0.1');
  await once(api, 'listening');
  start(resolve('.'), 19461);
  if (process.env.HOME_SNAPSHOT_BASELINE)
    start(resolve(process.env.HOME_SNAPSHOT_BASELINE), 19463);
  const chrome = spawn(
    process.env.CHROME_BIN ?? 'chromium',
    [
      '--headless',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=19462',
      `--user-data-dir=${temp}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  children.push(chrome);
  chrome.on('error', (error) => {
    throw error;
  });
  await ready('http://127.0.0.1:19461/api/healthz');
  if (process.env.HOME_SNAPSHOT_BASELINE)
    await ready('http://127.0.0.1:19463/api/healthz');
  await ready('http://127.0.0.1:19462/json/version');
  const target = await (
    await fetch('http://127.0.0.1:19462/json/new?about:blank', {
      method: 'PUT',
    })
  ).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');
  let id = 0;
  const pending = new Map();
  const hydrationErrors = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.consoleAPICalled') {
      const text = JSON.stringify(message.params.args);
      if (/hydration|Minified React error #4(18|23|25)/i.test(text))
        hydrationErrors.push(text);
    }
    // Production React reports a mismatch as an uncaught error, not a console call.
    if (message.method === 'Runtime.exceptionThrown') {
      const text = JSON.stringify(message.params.exceptionDetails);
      if (/hydration|Minified React error #4(18|23|25)/i.test(text))
        hydrationErrors.push(text);
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await call('Runtime.evaluate', { expression, returnByValue: true })).result
      .value;
  async function until(expression) {
    for (let n = 0; n < 100; n++) {
      const value = await evaluate(expression);
      if (value) return value;
      await delay(100);
    }
    throw new Error(`Browser condition failed: ${expression}`);
  }
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
    window.homeCounts = [];
    window.homeFirstFigure = null;
    new MutationObserver(() => {
      const text = document.querySelector('[aria-labelledby="governance-outlook"] dd')?.textContent ?? '';
      const value = text.match(/\\d[\\d,]* \\/ [\\d,]+/);
      if (value) { window.homeCounts.push(value[0]); window.homeFirstFigure ??= performance.now(); }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  `,
  });
  const records = [];
  for (const fixture of ['fresh', 'partial', 'stale', 'down']) {
    mode = fixture;
    const response = await fetch('http://127.0.0.1:19461/en', {
      headers: {
        Cookie: 'private-test=DO_NOT_FORWARD',
        Authorization: 'Bearer DO_NOT_FORWARD',
      },
    });
    assert.equal(response.status, 200);
    const source = await response.text();
    assert.ok(
      !source.includes('PRIVATE_SENTINEL'),
      'unknown private fields absent from HTML and hydration payload',
    );
    const dom = new JSDOM(source);
    dom.window.document.querySelectorAll('script').forEach((n) => n.remove());
    const doc = dom.window.document;
    const outlook = doc.querySelector('[aria-labelledby="governance-outlook"]');
    const text = outlook.textContent;
    assert.ok(doc.querySelector('a[href="/en/dreps/list"]'));
    assert.ok(doc.querySelector('a[href="/en/learn/cip-1694"]'));
    assert.ok(!doc.body.textContent.includes('PRIVATE_SENTINEL'));
    assert.match(text, /Source: Cardano/);
    assert.match(text, /Preview/);
    if (fixture === 'down') {
      assert.match(text, /We could not load the governance outlook/);
      assert.match(doc.body.textContent, /We could not load recent activity/);
      assert.doesNotMatch(text, /Loading governance outlook|₳\s*0\.00/);
    } else {
      assert.match(
        text,
        /812 \/ 1,204/,
        `Expected figures in the ${fixture} response before hydration`,
      );
      assert.ok(outlook.querySelector('time[datetime]'));
      assert.equal(doc.querySelectorAll('[data-entry-id]').length, 7);
      assert.ok(doc.querySelector('a[href="/en/dreps/drep1alice/timeline"]'));
      if (fixture === 'partial') assert.doesNotMatch(text, /₳\s*0\.00/);
      if (fixture === 'stale') {
        assert.match(text, /Data may be stale/);
        assert.ok(!doc.querySelector('[data-live="true"]'));
        assert.ok(
          !doc
            .querySelector('[data-home-activity]')
            .textContent.includes('Current epoch'),
        );
      }
    }
    assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/);
    records.push({ fixture, rawHTML: 'passed' });
    dom.window.close();
  }
  mode = 'fresh';
  // Whichever panel answers first, the response carries both panels' content.
  for (const panel of ['metrics', 'activity']) {
    const { promise, resolve: release } = Promise.withResolvers();
    gate = { panels: [panel], promise };
    const timer = setTimeout(release, 1000);
    try {
      const html = await (await fetch('http://127.0.0.1:19461/en')).text();
      const dom = new JSDOM(html);
      const outlook = dom.window.document.querySelector(
        '[aria-labelledby="governance-outlook"]',
      );
      assert.match(outlook.textContent, /812 \/ 1,204/, `${panel} last`);
      assert.doesNotMatch(outlook.textContent, /Loading governance outlook/);
      dom.window.close();
      records.push({ panel, streamedLast: 'passed' });
    } finally {
      clearTimeout(timer);
      gate = undefined;
      release();
    }
  }
  const visible = (selector) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].some(el => el.getClientRects().length > 0)`;
  const panels = {
    metrics: {
      content: '[aria-labelledby="governance-outlook"]',
      figure: '[aria-labelledby="governance-outlook"] dl',
      error: 'We could not load the governance outlook',
    },
    activity: {
      content: '[data-home-activity]',
      figure: '[data-home-activity] [data-entry-id]',
      error: 'We could not load recent activity',
    },
  };
  // Read the initial HTML while neither live API response is available.
  const shellGate = Promise.withResolvers();
  gate = { panels: Object.keys(panels), promise: shellGate.promise };
  try {
    const response = await fetch('http://127.0.0.1:19461/en', {
      signal: AbortSignal.timeout(4500),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const markers = [
      'id="home-title"',
      'data-testid="global-search-trigger"',
      'data-home-panel-loading="metrics"',
      'data-home-panel-loading="activity"',
    ];
    let html = '';
    while (!markers.every((marker) => html.includes(marker))) {
      const { value, done } = await reader.read();
      assert.ok(
        !done,
        'Home stream ended without the heading and both fallbacks',
      );
      html += decoder.decode(value, { stream: true });
    }
    gate = undefined;
    shellGate.resolve();
    while (!(await reader.read()).done) {
      /* Drain before the next navigation. */
    }
    records.push({ panels: 'both held', initialHTML: 'passed' });
  } finally {
    gate = undefined;
    shellGate.resolve();
  }
  for (const [panel, other] of [
    ['metrics', 'activity'],
    ['activity', 'metrics'],
  ]) {
    const loading = `[data-home-panel-loading="${panel}"]`;
    for (const reject of [false, true]) {
      await call('Page.navigate', { url: 'about:blank' });
      const before = requests.length;
      const { promise, resolve: release } = Promise.withResolvers();
      gate = { panels: [panel], promise };
      unavailablePanel = reject ? panel : undefined;
      try {
        await call('Page.navigate', { url: 'http://127.0.0.1:19461/en' });
        await until(
          [
            visible('#home-title'),
            visible('[data-testid="global-search-trigger"]'),
            visible('#home-drep-band'),
            visible(loading),
            visible(panels[other].figure),
          ].join(' && '),
        );
        assert.equal(await evaluate(visible(panels[panel].content)), false);
        assert.equal(
          requests.slice(before).filter((r) => r.path.endsWith(`/${panel}`))
            .length,
          1,
          `No browser ${panel} fetch while its server seed is pending`,
        );
      } finally {
        gate = undefined;
        release();
      }
      if (reject) {
        const { content, error } = panels[panel];
        await until(
          `${visible(content)} && document.querySelector(${JSON.stringify(content)}).textContent.includes(${JSON.stringify(error)})`,
        );
        // Retry through the real client query, without reloading the document.
        const retryButton = `[...document.querySelector(${JSON.stringify(content)}).querySelectorAll('button')].find(el => /try again|retry/i.test(el.textContent))`;
        await until(
          `document.querySelector('header[data-header-hydrated="true"]') && (${retryButton})?.disabled === false`,
        );
        unavailablePanel = undefined;
        await evaluate(`(${retryButton}).click()`);
      }
      try {
        await until(
          `${visible(panels[panel].figure)} && !(${visible(loading)}) && !document.querySelector(${JSON.stringify(panels[panel].content)})?.textContent.includes(${JSON.stringify(panels[panel].error)})`,
        );
      } catch (error) {
        const content = await evaluate(
          `document.querySelector(${JSON.stringify(panels[panel].content)})?.textContent`,
        );
        const paths = requests.slice(before).map((request) => request.path);
        throw new Error(
          `${panel} did not ${reject ? 'recover on retry' : 'render on release'}: ${content}; API paths: ${paths.join(', ')}`,
          { cause: error },
        );
      }
      assert.ok(await evaluate(visible(panels[other].figure)));
      records.push({
        panel,
        result: reject ? 'rejected and retried' : 'released',
        shellBeforePanel: 'passed',
      });
    }
  }
  mode = 'stale';
  const before = requests.length;
  await call('Page.navigate', { url: 'http://127.0.0.1:19461/en' });
  await until(
    `document.readyState === 'complete' && !!document.querySelector('#home-title')`,
  );
  await until(
    `!!document.querySelector('header[data-header-hydrated="true"]')`,
  );
  assert.deepEqual(await evaluate('[...new Set(window.homeCounts)]'), [
    '812 / 1,204',
  ]);
  assert.equal(
    requests.slice(before).filter((r) => r.path.endsWith('/metrics')).length,
    1,
    'one server seed, no duplicate mount request',
  );
  mode = 'fresh';
  count = 813;
  await evaluate(
    `[...document.querySelectorAll('button')].find(n => n.textContent === 'Check again').click()`,
  );
  assert.ok(
    await evaluate(`document.body.textContent.includes('812 / 1,204')`),
  );
  await until(`document.body.textContent.includes('813 / 1,204')`);
  assert.deepEqual(hydrationErrors, []);
  assert.ok(
    requests.every((r) => !r.cookie && !r.authorization),
    'public loads never forwarded visitor credentials',
  );
  const timings = [];
  count = 812;
  // Compare cold browser caches with both server processes already warm.
  await fetch('http://127.0.0.1:19461/en').then((r) => r.arrayBuffer());
  if (process.env.HOME_SNAPSHOT_BASELINE)
    await fetch('http://127.0.0.1:19463/en').then((r) => r.arrayBuffer());
  for (let i = 0; i < 3; i++) {
    for (const [label, port] of [
      ['baseline', 19463],
      ['seeded', 19461],
    ]) {
      if (label === 'baseline' && !process.env.HOME_SNAPSHOT_BASELINE) continue;
      await call('Page.navigate', { url: 'about:blank' });
      await call('Network.clearBrowserCache');
      await call('Page.navigate', { url: `http://127.0.0.1:${port}/en` });
      await until(
        `document.readyState === 'complete' && window.homeFirstFigure`,
      );
      timings.push(
        await evaluate(
          `(() => { const n = performance.getEntriesByType('navigation')[0]; return {label: '${label}', ttfbMs: n.responseStart, domContentLoadedMs: n.domContentLoadedEventEnd, firstFigureMs: window.homeFirstFigure}; })()`,
        ),
      );
    }
  }
  const result = {
    conditions:
      'Production builds with warm servers; headless Chrome; fresh browser HTTP cache per navigation; localhost API with 150ms delay per public request; 3 alternating navigations per build; no CPU/network throttling; not field CWV.',
    apiConfiguration: useRuntimeEnv ? 'container-entrypoint' : 'build-time',
    records,
    hydration: 'passed',
    credentialIsolation: 'passed',
    timings,
  };
  console.log(JSON.stringify(result, null, 2));
  if (process.env.HOME_SNAPSHOT_EVIDENCE)
    writeFileSync(
      process.env.HOME_SNAPSHOT_EVIDENCE,
      JSON.stringify(result, null, 2),
    );
} finally {
  socket?.close();
  for (const child of children) child.kill('SIGTERM');
  api.closeAllConnections();
  api.close();
  await Promise.all(
    children.map((child) =>
      child.exitCode !== null ? Promise.resolve() : once(child, 'exit'),
    ),
  );
  rmSync(temp, { recursive: true, force: true });
}
