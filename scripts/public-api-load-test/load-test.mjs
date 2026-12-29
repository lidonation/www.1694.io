#!/usr/bin/env node
// Loads /v1 on Preview far past its limits and measures whether the site notices (#906).
// How to run it: docs/runbooks/public-api.md. The load and the pass mark:
// docs/specs/906-public-api-load-test.md.
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

/** What the site may lose while /v1 is overloaded. */
export const PASS_MARK = {
  slowerShare: 0.2,
  slowerMs: 100,
  errorShare: 0.005,
  connectionShare: 0.9,
  redisGrowth: 0.1,
  gatewayErrorShare: 0.005,
};

/** What makes a run count as an overload by many clients. */
export const VALID_RUN = {
  sentShare: 0.95,
  shedShare: 0.01,
  answeredShare: 0.01,
  limitedShare: 0.01,
  generatorDelayMs: 50,
};

/** Pages and API routes that people open. Cloudflare caches none of them. */
export const SITE_PATHS = {
  pages: [
    '/en',
    '/en/dreps',
    '/en/cardano-governance-actions',
    '/en/cardano-treasury-funded-entities',
    '/en/analytics',
  ],
  api: ['/dreps?page=1', '/governance-actions', '/entities', '/funding-groups'],
};

const TIMEOUT_MS = 15_000;
const HEADERS = { 'user-agent': '1694-load-test/1.0' };

/** Production has nothing to gain from this test. */
export function previewOrigin(value) {
  const url = new URL(value);
  if (
    !/(^|[.-])preview([.-]|$)/.test(url.hostname) &&
    !['localhost', '127.0.0.1'].includes(url.hostname)
  )
    throw new Error(
      `${url.hostname} is not Preview. This test never loads production.`,
    );
  return url.origin;
}

/** Address `n` of the range that RFC 2544 keeps for load tests: 198.18.0.0/15. */
export function clientAddress(n) {
  const host = (n % 0x1fffe) + 1;
  return `198.${18 + (host >> 16)}.${(host >> 8) & 255}.${host & 255}`;
}

/**
 * Path `n` of the load. The routes take turns. Every page size, page and period makes
 * another copy, so neither the pods' cache nor a shared read can answer for them.
 */
export function loadPath(n, { actions, dreps, entities, epoch }) {
  const pick = (list, i) => encodeURIComponent(list[i % list.length]);
  const routes = [
    (i) =>
      `/v1/dreps?pageSize=${(i % 50) + 1}&page=${(Math.floor(i / 50) % 200) + 1}`,
    (i) => `/v1/dreps/${pick(dreps, i)}`,
    (i) =>
      `/v1/dreps/${pick(dreps, i)}/votes?pageSize=${(Math.floor(i / dreps.length) % 50) + 1}`,
    (i) =>
      `/v1/governance-actions?pageSize=${(i % 50) + 1}&page=${(Math.floor(i / 50) % 20) + 1}`,
    (i) => `/v1/governance-actions/${pick(actions, i)}`,
    (i) =>
      `/v1/governance-actions/${pick(actions, i)}/votes?pageSize=${(Math.floor(i / actions.length) % 50) + 1}`,
    (i) => `/v1/entities/${pick(entities, i)}`,
    (i) => {
      const to = Math.max(epoch - (i % 100), 1);
      return `/v1/treasury?from=${Math.max(to - (Math.floor(i / 100) % 100), 0)}&to=${to}`;
    },
  ];
  return routes[n % routes.length](Math.floor(n / routes.length));
}

export function percentile(values, share) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(Math.ceil(sorted.length * share) - 1, 0)];
}

/** Samples are `{ ms, status }`; status 0 is a timeout or a broken connection. */
export function summarize(samples) {
  const failed = samples.filter(({ status }) => status !== 200).length;
  return {
    requests: samples.length,
    p50: percentile(
      samples.map(({ ms }) => ms),
      0.5,
    ),
    p95: percentile(
      samples.map(({ ms }) => ms),
      0.95,
    ),
    errorShare: samples.length ? failed / samples.length : null,
  };
}

const percent = (share) => `${(share * 100).toFixed(2)}%`;
const check = (name, ok, detail) => ({
  name,
  result: ok ? 'PASS' : 'FAIL',
  detail,
});
const notMeasured = (name, detail) => ({
  name,
  result: 'NOT MEASURED',
  detail,
});

/** The site against its own normal, for one group of paths. */
export function siteChecks(group, before, during) {
  if (!before.requests || !during.requests)
    return [notMeasured(`site ${group}`, 'no samples')];
  const most =
    before.p95 +
    Math.max(before.p95 * PASS_MARK.slowerShare, PASS_MARK.slowerMs);
  return [
    check(
      `site ${group}: p95`,
      during.p95 <= most,
      `${Math.round(before.p95)} ms before, ${Math.round(during.p95)} ms during, at most ${Math.round(most)} ms`,
    ),
    check(
      `site ${group}: errors`,
      during.errorShare < PASS_MARK.errorShare,
      `${percent(during.errorShare)} during, under ${percent(PASS_MARK.errorShare)}`,
    ),
  ];
}

/** Values from Prometheus. A missing one is never a pass. */
export function platformChecks({
  connections,
  poolerClients,
  redis,
  gatewayErrors,
}) {
  const growth = redis.during / redis.before - 1;
  const moreErrors = gatewayErrors.during - gatewayErrors.before;
  const atMost = (name, value, most, detail) =>
    Number.isFinite(value)
      ? check(name, value <= most, `${detail}, at most ${percent(most)}`)
      : notMeasured(name, 'no value');
  return [
    atMost(
      'database connections',
      connections,
      PASS_MARK.connectionShare,
      `${percent(connections)} of max_connections at the peak`,
    ),
    atMost(
      "clients of the app's pooler",
      poolerClients,
      PASS_MARK.connectionShare,
      `${percent(poolerClients)} of max_client_conn at the peak`,
    ),
    atMost(
      "the app's Redis memory",
      growth,
      PASS_MARK.redisGrowth,
      `${percent(growth)} more at the peak`,
    ),
    atMost(
      'Cardano gateway errors',
      moreErrors,
      PASS_MARK.gatewayErrorShare,
      `${percent(gatewayErrors.before)} before, ${percent(gatewayErrors.during)} during, a rise of ${percent(moreErrors)}`,
    ),
  ];
}

/** Whether this was the load it claims to be. Without that the site's figures prove nothing. */
export function runChecks({ rate, sentRate, codes, siteBefore, delayMs }) {
  const sent = Object.values(codes).reduce((sum, n) => sum + n, 0);
  const share = (...wanted) =>
    wanted.reduce((sum, code) => sum + (codes[code] ?? 0), 0) /
    Math.max(sent, 1);
  return [
    check(
      'load sent',
      sentRate >= rate * VALID_RUN.sentShare,
      `${sent} requests, ${Math.round(sentRate)} a second of ${rate}`,
    ),
    check(
      '/v1 was overloaded',
      share(503, 0) >= VALID_RUN.shedShare,
      `${percent(share(503, 0))} refused or timed out, at least ${percent(VALID_RUN.shedShare)}`,
    ),
    check(
      'the client limit hid nothing',
      share(429) < VALID_RUN.limitedShare,
      `${percent(share(429))} got a 429`,
    ),
    check(
      '/v1 was on',
      share(404) < 0.5 && share(200) >= VALID_RUN.answeredShare,
      `${percent(share(200))} got a 200, ${percent(share(404))} a 404`,
    ),
    check(
      'the site was healthy before',
      siteBefore.requests > 0 && siteBefore.errorShare < PASS_MARK.errorShare,
      siteBefore.requests
        ? `${percent(siteBefore.errorShare)} errors`
        : 'no samples',
    ),
    check(
      'the generator kept up',
      delayMs <= VALID_RUN.generatorDelayMs,
      `p99 delay ${Math.round(delayMs)} ms, at most ${VALID_RUN.generatorDelayMs} ms`,
    ),
  ];
}

/** 0 when all is well, 1 when the site suffered, 2 when the run cannot tell. */
export function exitCode(run, site) {
  if (site.some(({ result }) => result === 'FAIL')) return 1;
  return [...run, ...site].every(({ result }) => result === 'PASS') ? 0 : 2;
}

async function request(url, headers) {
  const started = performance.now();
  let status = 0;
  try {
    const answer = await fetch(url, {
      headers: { ...HEADERS, ...headers },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await answer.arrayBuffer();
    status = answer.status;
  } catch {
    // Stays 0: no answer.
  }
  return { status, ms: performance.now() - started };
}

/**
 * Starts requests at a fixed rate, however long the answers take, and waits for the last
 * one. Gives the rate it reached.
 */
export async function atRate(rate, seconds, start) {
  const total = Math.round(rate * seconds);
  const running = new Set();
  const began = performance.now();
  for (let n = 0; n < total;) {
    const due = Math.min(
      Math.floor(((performance.now() - began) / 1000) * rate) + 1,
      total,
    );
    for (; n < due; n++) {
      const one = start(n, (performance.now() - began) / 1000).finally(() =>
        running.delete(one),
      );
      running.add(one);
    }
    await sleep(5);
  }
  const reached = total / Math.max((performance.now() - began) / 1000, seconds);
  await Promise.all(running);
  return reached;
}

async function measureSite(origins, rate, seconds) {
  const samples = { pages: [], api: [] };
  const targets = Object.entries(SITE_PATHS).flatMap(([group, paths]) =>
    paths.map((path) => ({ group, url: origins[group] + path })),
  );
  await atRate(rate, seconds, async (n) => {
    const { group, url } = targets[n % targets.length];
    samples[group].push(await request(url));
  });
  return samples;
}

/** Records to ask for. Fails when /v1 is off, because then there is nothing to test. */
export async function readRecords(api) {
  let n = 0;
  const read = async (path) => {
    const answer = await fetch(api + path, {
      headers: { ...HEADERS, 'x-forwarded-for': clientAddress(100_000 + n++) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok)
      throw new Error(
        `${path} answered ${answer.status}. Is the public-api setting on?`,
      );
    return answer.json();
  };
  const all = async (route, key, pages) => {
    const found = [];
    for (let page = 1; page <= pages; page++) {
      const { data, page: info } = await read(
        `${route}?pageSize=50&page=${page}`,
      );
      found.push(...data.map((record) => record[key]));
      if (page >= info.totalPages) break;
    }
    if (!found.length) throw new Error(`${route} is empty`);
    return found;
  };
  await read('/v1');
  const { freshness } = await read('/v1/governance-actions?pageSize=1');
  return {
    actions: await all('/v1/governance-actions', 'id', 6),
    dreps: await all('/v1/dreps', 'id', 20),
    entities: await all('/v1/entities', 'slug', 4),
    epoch: freshness.epoch ?? 1000,
  };
}

/** The figures that only Prometheus has, for the time before and during the load. */
export async function readPlatform(prometheus, { namespace, before, during }) {
  const value = async (query, { end }) => {
    if (!prometheus) return NaN;
    const url = new URL(`${prometheus.replace(/\/$/, '')}/api/v1/query`);
    url.searchParams.set('query', query);
    url.searchParams.set('time', String(end));
    try {
      const answer = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const { data } = await answer.json();
      return Number(data.result[0]?.value[1] ?? NaN);
    } catch {
      return NaN;
    }
  };
  const range = ({ start, end }) => `${Math.max(Math.round(end - start), 60)}s`;
  const database = `job="${namespace}/www-1694-cnpg-cluster"`;
  const pooler = `job="${namespace}/www-1694-cnpg-pooler"`;
  const redis = `namespace="${namespace}",job="www-1694-redis-ha-metrics"`;
  // Preview's gateway: the one the public pods and the app both read.
  const gateway = 'namespace="koios-gateway",network="preview"';
  const peak = (expression, period) =>
    value(`max_over_time((${expression})[${range(period)}:30s])`, period);
  const gatewayErrors = (period) => {
    const increase = (labels) =>
      `sum(increase(cardanoapis_requests_total{${labels}}[${range(period)}]))`;
    return value(
      `(${increase(`${gateway},status=~"5.."`)} or vector(0)) / (${increase(gateway)} > 0)`,
      period,
    );
  };
  const memory = `max(redis_memory_used_bytes{${redis}})`;
  // The app's pooler allows 200 clients on each pod (chart/templates/cnpg.pooler.yaml).
  const clients = `cnpg_pgbouncer_pools_cl_active{${pooler}} + cnpg_pgbouncer_pools_cl_waiting{${pooler}}`;
  const [
    connections,
    poolerClients,
    redisBefore,
    redisDuring,
    errorsBefore,
    errorsDuring,
  ] = await Promise.all([
    peak(
      `max(sum by (pod) (cnpg_backends_total{${database}}) / on (pod) max by (pod) (cnpg_pg_settings_setting{${database},name="max_connections"}))`,
      during,
    ),
    peak(`max(sum by (pod) (${clients})) / 200`, during),
    peak(memory, before),
    peak(memory, during),
    gatewayErrors(before),
    gatewayErrors(during),
  ]);
  return {
    connections,
    poolerClients,
    redis: { before: redisBefore, during: redisDuring },
    gatewayErrors: { before: errorsBefore, during: errorsDuring },
  };
}

const table = (rows) =>
  rows
    .map(({ result, name, detail }) => `| ${name} | ${result} | ${detail} |`)
    .join('\n');

export async function run(options, print = console.log) {
  const api = previewOrigin(options.api);
  const origins = {
    pages: previewOrigin(options.site),
    api: previewOrigin(options['site-api']),
  };
  const number = (name) => {
    const value = Number(options[name]);
    if (!(value > 0)) throw new Error(`--${name} must be above 0`);
    return value;
  };
  const [rate, seconds, baselineSeconds, clients, siteRate] = [
    'rate',
    'seconds',
    'baseline-seconds',
    'clients',
    'site-rate',
  ].map(number);

  const records = await readRecords(api);
  const now = () => Date.now() / 1000;
  print(`Measuring the site for ${baselineSeconds} s without load.`);
  const before = { start: now() };
  const siteBefore = await measureSite(origins, siteRate, baselineSeconds);
  before.end = now();

  print(
    `Sending ${rate} requests/s to /v1 for ${seconds} s from ${clients} addresses.`,
  );
  const codes = {};
  const minutes = [];
  const delay = monitorEventLoopDelay();
  delay.enable();
  const during = { start: now() };
  const [siteDuring, sentRate] = await Promise.all([
    measureSite(origins, siteRate, seconds),
    atRate(rate, seconds, async (n, second) => {
      const { status } = await request(api + loadPath(n, records), {
        'x-forwarded-for': clientAddress(n % clients),
      });
      codes[status] = (codes[status] ?? 0) + 1;
      const minute = (minutes[Math.floor(second / 60)] ??= {});
      minute[status] = (minute[status] ?? 0) + 1;
    }),
  ]);
  during.end = now();
  delay.disable();
  // One more scrape, so the last minute is in the figures.
  if (options.prometheus) await sleep(45_000);
  const platform = await readPlatform(options.prometheus, {
    namespace: options.namespace,
    before,
    during,
  });

  const every = (samples) => summarize([...samples.pages, ...samples.api]);
  const runResult = runChecks({
    rate,
    sentRate,
    codes,
    siteBefore: every(siteBefore),
    delayMs: delay.percentile(99) / 1e6,
  });
  const siteResult = [
    ...Object.keys(SITE_PATHS).flatMap((group) =>
      siteChecks(
        group,
        summarize(siteBefore[group]),
        summarize(siteDuring[group]),
      ),
    ),
    ...platformChecks(platform),
  ];
  const code = exitCode(runResult, siteResult);
  print(
    [
      '',
      `## ${['PASS', 'FAIL: the site suffered', 'NO VERDICT: this run cannot tell'][code]}`,
      '',
      `${new Date(during.start * 1000).toISOString()}, ${rate} requests/s for ${seconds} s from ${clients} addresses.`,
      '',
      '| The run | Result | Measured |',
      '| --- | --- | --- |',
      table(runResult),
      '',
      '| Pass mark | Result | Measured |',
      '| --- | --- | --- |',
      table(siteResult),
      '',
      'Answers of `/v1` in each minute (0 is no answer):',
      '',
      ...Array.from(
        minutes,
        (minute, i) => `- ${i + 1}: ${JSON.stringify(minute ?? {})}`,
      ),
    ].join('\n'),
  );
  return code;
}

const OPTIONS = {
  api: 'http://www-1694-public-api-service.voltaire-preview.svc.cluster.local',
  site: 'https://preview.1694.io',
  'site-api': 'https://preview-api.1694.io',
  prometheus: '',
  namespace: 'voltaire-preview',
  rate: '300',
  seconds: '900',
  'baseline-seconds': '300',
  clients: '1000',
  'site-rate': '3',
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values } = parseArgs({
    options: Object.fromEntries(
      Object.entries(OPTIONS).map(([name, value]) => [
        name,
        { type: 'string', default: value },
      ]),
    ),
  });
  try {
    process.exitCode = await run(values);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
