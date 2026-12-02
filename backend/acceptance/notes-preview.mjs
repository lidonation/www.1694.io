import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const roles = ['anonymous', 'nonDelegator', 'delegator', 'owner'];
const id = (value) =>
  Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
export function validateFixture(value) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(
    Object.keys(value).sort(),
    [
      'drepId',
      'everyone',
      'delegators',
      'myself',
      'missing',
      'stakeKeys',
    ].sort(),
  );
  assert.ok(id(value.drepId));
  assert.ok(Array.isArray(value.everyone) && value.everyone.length === 12);
  assert.ok(Array.isArray(value.delegators) && value.delegators.length === 2);
  const ids = [
    ...value.everyone,
    ...value.delegators,
    value.myself,
    value.missing,
  ];
  assert.ok(ids.every(id) && new Set(ids).size === 16);
  assert.ok(Array.isArray(value.stakeKeys) && value.stakeKeys.length === 2);
  assert.ok(
    value.stakeKeys.every(
      (key) => typeof key === 'string' && key.length > 0 && key.length <= 256,
    ),
  );
  return value;
}
function origin(value) {
  const url = new URL(value);
  assert.ok(
    url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)),
  );
  assert.ok(!url.username && !url.password && !url.search && !url.hash);
  return url.href.replace(/\/$/, '');
}
function get(base, path, cookie, body) {
  const url = new URL(base + path);
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(
      url,
      {
        method: 'GET',
        headers: {
          accept: 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
          ...(data
            ? {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(data),
              }
            : {}),
        },
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024)
            res.destroy(new Error('Response too large'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          try {
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: JSON.parse(text),
            });
          } catch {
            reject(new Error('Expected JSON'));
          }
        });
      },
    );
    const timer = setTimeout(
      () => req.destroy(new Error('Deadline exceeded')),
      15000,
    );
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end(data);
  });
}
function privateRead(response) {
  assert.match(response.headers['cache-control'] ?? '', /\bprivate\b/);
  assert.match(response.headers['cache-control'] ?? '', /\bno-store\b/);
  assert.match(response.headers.vary ?? '', /(?:^|,\s*)Cookie(?:,|$)/i);
}
const requestFailures = [
  'Deadline exceeded',
  'Expected JSON',
  'Response too large',
];
/** A payload-free failure category: never an assertion message, URL or body. */
function failureReason(error) {
  if (error instanceof assert.AssertionError) return 'unexpected response';
  if (requestFailures.includes(error?.message)) return error.message;
  if (typeof error?.code === 'string' && /^E[A-Z_]+$/.test(error.code))
    return error.code;
  return 'request failed';
}
const sorted = (ids) => [...ids].sort((a, b) => a - b);
function sameAnswer(a, b) {
  assert.equal(a.status, b.status);
  assert.deepEqual(a.body, b.body);
  for (const header of [
    'cache-control',
    'vary',
    'content-type',
    'content-length',
    'etag',
    'x-robots-tag',
  ])
    assert.equal(a.headers[header], b.headers[header]);
}

/** Read-only evidence collector: never asserts full product acceptance. */
export async function verifyPreview({ apiUrl, fixture, sessions = {} }) {
  const base = origin(apiUrl);
  if (fixture !== undefined) validateFixture(fixture);
  for (const cookie of Object.values(sessions))
    assert.match(cookie, /^__Host-session1694=[A-Za-z0-9._~-]+$/);
  const checks = [];
  const check = async (name, action) => {
    try {
      await action();
      checks.push({ name, status: 'pass' });
    } catch (error) {
      checks.push({ name, status: 'fail', reason: failureReason(error) });
    }
  };
  const blocked = (name) => checks.push({ name, status: 'blocked' });
  await check(
    'S1 anonymous feed and private/no-store headers (smoke only)',
    async () => {
      const r = await get(base, '/notes/all');
      privateRead(r);
      assert.equal(r.status, 200);
      assert.ok(Array.isArray(r.body.notes));
      assert.ok(
        Number.isInteger(r.body.total) && r.body.total >= r.body.notes.length,
      );
      assert.ok(r.body.notes.every((n) => n.sharing === 'everyone'));
    },
  );
  if (fixture === undefined)
    blocked('S1/S2/S3 controlled 12/12/14/15 fixture missing');
  else {
    const profile = `/notes/drep/${fixture.drepId}`;
    await check(
      'S1/S2/S3 forged query and GET body identities do not change anonymous answers',
      async () => {
        for (const path of [
          '/notes/all',
          profile,
          `/notes/${fixture.delegators[0]}/single`,
          `/notes/${fixture.myself}/single`,
        ]) {
          const baseline = await get(base, path);
          assert.ok([200, 404].includes(baseline.status));
          privateRead(baseline);
          for (const key of fixture.stakeKeys) {
            const identity = {
              stakeKey: key,
              stakeKeyBech32: key,
              stakeKeys: { stakeKey: key, stakeKeyBech32: key },
            };
            const query = new URLSearchParams({
              stakeKey: key,
              stakeKeyBech32: key,
              'stakeKeys[stakeKey]': key,
              'stakeKeys[stakeKeyBech32]': key,
            });
            sameAnswer(baseline, await get(base, `${path}?${query}`));
            sameAnswer(baseline, await get(base, path, undefined, identity));
          }
        }
      },
    );
    for (const role of roles) {
      const cookie = sessions[role];
      if (role !== 'anonymous' && !cookie) {
        blocked(`S1/S2/S3 ${role} real session missing`);
        continue;
      }
      const allowed = [
        ...fixture.everyone,
        ...(['delegator', 'owner'].includes(role) ? fixture.delegators : []),
        ...(role === 'owner' ? [fixture.myself] : []),
      ];
      const forbidden = [
        ...fixture.everyone,
        ...fixture.delegators,
        fixture.myself,
      ].filter((n) => !allowed.includes(n));
      await check(
        `S2 ${role} profile paging and aggregate consistency`,
        async () => {
          const collected = [];
          let cursor;
          let numbers;
          let finished = false;
          for (let page = 0; page < 10; page++) {
            const r = await get(
              base,
              profile + (cursor ? `?cursor=${cursor}` : ''),
              cookie,
            );
            privateRead(r);
            assert.equal(r.status, 200);
            assert.equal(r.body.total, allowed.length);
            assert.equal(r.body.delegationCheckFailed, false);
            assert.equal(
              r.body.notes.length,
              Math.min(10, allowed.length - collected.length),
            );
            assert.equal(r.body.numbers.total, allowed.length);
            if (numbers) assert.deepEqual(r.body.numbers, numbers);
            numbers = r.body.numbers;
            collected.push(...r.body.notes);
            cursor = r.body.nextCursor;
            if (cursor === null) {
              finished = true;
              break;
            }
            assert.ok(/^[1-9]\d*$/.test(String(cursor)));
          }
          assert.ok(finished);
          assert.deepEqual(sorted(collected.map((n) => n.id)), sorted(allowed));
          const reactions = { like: 0, thumbsup: 0, thumbsdown: 0, rocket: 0 };
          for (const note of collected)
            for (const kind of Object.keys(reactions))
              reactions[kind] += note.reactions[kind];
          assert.deepEqual(numbers.reactions, reactions);
          assert.equal(
            numbers.reactionCount,
            Object.values(reactions).reduce((a, b) => a + b, 0),
          );
          assert.equal(
            numbers.responseCount,
            collected.reduce((sum, n) => sum + n.responseCount, 0),
          );
          assert.ok(
            Array.isArray(numbers.months) && Array.isArray(numbers.tags),
          );
        },
      );
      await check(
        `S1 ${role} global cursor paging in both directions`,
        async () => {
          const all = [];
          let path = '/notes/all';
          let total;
          let pages = 1;
          for (let page = 0; page < pages; page++) {
            const r = await get(base, path, cookie);
            privateRead(r);
            assert.equal(r.status, 200);
            assert.equal(r.body.delegationCheckFailed, false);
            total ??= r.body.total;
            assert.equal(r.body.total, total);
            assert.ok(Number.isSafeInteger(total) && total >= 0);
            // Every full page plus the empty page that ends the walk.
            pages = Math.ceil(total / 10) + 1;
            assert.ok(r.body.notes.length <= 10);
            all.push(...r.body.notes.map((n) => n.id));
            if (!r.body.notes.length) break;
            const cursor = r.body.notes.at(-1).id;
            assert.ok(id(cursor));
            path = `/notes/all?currentNoteCursor=${cursor}&request=before`;
          }
          assert.equal(all.length, total);
          assert.equal(new Set(all).size, all.length);
          for (const n of allowed) assert.ok(all.includes(n));
          for (const n of forbidden) assert.ok(!all.includes(n));
          const newer = [];
          let cursor = all.at(-1);
          for (let page = 0; page < pages && cursor; page++) {
            const r = await get(
              base,
              `/notes/all?currentNoteCursor=${cursor}&request=after`,
              cookie,
            );
            assert.equal(r.status, 200);
            privateRead(r);
            assert.equal(r.body.total, total);
            if (!r.body.notes.length) break;
            newer.push(...r.body.notes.map((n) => n.id));
            cursor = r.body.notes[0].id;
            assert.ok(id(cursor));
          }
          assert.deepEqual(sorted(newer), sorted(all.slice(0, -1)));
        },
      );
      await check(
        `S3 ${role} single-note audience and unavailable equivalence`,
        async () => {
          for (const n of allowed) {
            const r = await get(base, `/notes/${n}/single`, cookie);
            privateRead(r);
            assert.equal(r.status, 200);
            assert.equal(r.body.id, n);
          }
          if (role !== 'owner') {
            const hidden = await get(
              base,
              `/notes/${fixture.myself}/single`,
              cookie,
            );
            const missing = await get(
              base,
              `/notes/${fixture.missing}/single`,
              cookie,
            );
            assert.equal(hidden.status, 404);
            privateRead(hidden);
            sameAnswer(hidden, missing);
          }
          if (!['delegator', 'owner'].includes(role))
            for (const n of fixture.delegators) {
              const r = await get(base, `/notes/${n}/single`, cookie);
              privateRead(r);
              assert.equal(r.status, 200);
              assert.equal(r.body.status, 'for_delegators');
              assert.ok(r.body.author);
              assert.ok(
                Object.keys(r.body).every((key) =>
                  ['status', 'author', 'delegationCheckFailed'].includes(key),
                ),
              );
              assert.ok(
                Object.keys(r.body.author).every((key) =>
                  ['drepId', 'voterId'].includes(key),
                ),
              );
            }
        },
      );
    }
  }
  blocked(
    'Timeline, restricted HTML/metadata, delegation revocation and exact month/tag fixtures pending',
  );
  blocked(
    'S4/S5/S12 authenticated writes, S6/S7/S11/S13 interactions/uploads and legacy storage confirmation pending',
  );
  blocked(
    'Owner real-wallet journeys, notifications/rationale, native browsers, VoiceOver/NVDA and zoom pending',
  );
  return {
    environment: base,
    observedAt: new Date().toISOString(),
    method: 'read-only HTTP; no wallet/chain mutations',
    accepted: false,
    checks,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const fixture = process.env.NOTES_PREVIEW_FIXTURE
      ? JSON.parse(await readFile(process.env.NOTES_PREVIEW_FIXTURE, 'utf8'))
      : undefined;
    const sessions = Object.fromEntries(
      roles
        .filter((r) => r !== 'anonymous')
        .flatMap((role) => {
          const value =
            process.env[
              `NOTES_PREVIEW_${role.replace('nonDelegator', 'NON_DELEGATOR').toUpperCase()}_COOKIE`
            ];
          return value ? [[role, value]] : [];
        }),
    );
    const report = await verifyPreview({
      apiUrl: process.env.NOTES_PREVIEW_API ?? 'https://preview-api.1694.io',
      fixture,
      sessions,
    });
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.checks.some((c) => c.status !== 'pass') ? 1 : 0;
  } catch {
    console.error(
      'Invalid Notes verifier configuration; check origin, fixture and cookie environment variables.',
    );
    process.exitCode = 2;
  }
}
