import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { verifyPreview, validateFixture } from './notes-preview.mjs';

const fixture = () => ({
  drepId: 7,
  everyone: Array.from({ length: 12 }, (_, i) => i + 1),
  delegators: [13, 14],
  myself: 15,
  missing: 999,
  stakeKeys: ['owner-key', 'delegator-key'],
});
async function server(handler, run) {
  const app = createServer(handler).listen(0, '127.0.0.1');
  await once(app, 'listening');
  try {
    await run(`http://127.0.0.1:${app.address().port}`);
  } finally {
    app.closeAllConnections();
    await new Promise((resolve) => app.close(resolve));
  }
}
function reply(res, value, status = 200) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'private, no-store',
    vary: 'Cookie',
  });
  res.end(JSON.stringify(value));
}

test('requires disjoint, complete 12/2/1 fixtures without session material', () => {
  assert.doesNotThrow(() => validateFixture(fixture()));
  for (const bad of [
    { ...fixture(), everyone: [] },
    { ...fixture(), myself: 14 },
    { ...fixture(), missing: 15 },
    { ...fixture(), drepId: '../other' },
    { ...fixture(), cookie: 'secret' },
    { ...fixture(), stakeKeys: [] },
  ])
    assert.throws(() => validateFixture(bad));
});
test('anonymous empty feed is smoke only and required acceptance stays blocked', async () => {
  await server(
    (req, res) => reply(res, { notes: [], total: 0 }),
    async (url) => {
      const result = await verifyPreview({ apiUrl: url });
      assert.equal(result.checks[0].status, 'pass');
      assert.equal(result.accepted, false);
      assert.ok(result.checks.some((c) => c.status === 'blocked'));
    },
  );
});
test('public feed leaks and missing cache protection fail without printing payload', async () => {
  for (const leak of [true, false]) {
    await server(
      (req, res) => {
        if (leak)
          reply(res, {
            notes: [{ id: 15, sharing: 'myself', content: 'SECRET_SENTINEL' }],
            total: 1,
          });
        else res.end(JSON.stringify({ notes: [], total: 0 }));
      },
      async (url) => {
        const result = await verifyPreview({ apiUrl: url });
        assert.equal(result.checks[0].status, 'fail');
        assert.equal(result.checks[0].reason, 'unexpected response');
        assert.ok(!JSON.stringify(result).includes('SECRET_SENTINEL'));
      },
    );
  }
});
test('never follows redirects or forwards session cookies across origins', async () => {
  let received = false;
  await server(
    (req, res) => {
      received = true;
      res.end('{}');
    },
    async (other) => {
      await server(
        (req, res) => {
          res.writeHead(302, { location: other });
          res.end();
        },
        async (url) => {
          const result = await verifyPreview({
            apiUrl: url,
            fixture: fixture(),
            sessions: { owner: '__Host-session1694=SECRET_COOKIE' },
          });
          assert.equal(result.checks[0].status, 'fail');
          assert.equal(result.checks[0].reason, 'Expected JSON');
          assert.equal(received, false);
          assert.ok(!JSON.stringify(result).includes('SECRET_COOKIE'));
        },
      );
    },
  );
});
test('forged query AND GET body identities are checked; every request is GET', async () => {
  const requests = [];
  await server(
    async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      requests.push({
        method: req.method,
        url: req.url,
        body,
        cookie: req.headers.cookie,
      });
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/notes/all')
        return reply(res, { notes: [], total: 0, nextCursor: null });
      if (url.pathname.includes('/single'))
        return reply(res, { message: 'unavailable' }, 404);
      reply(res, {
        notes: [],
        total: 0,
        numbers: { total: 0 },
        nextCursor: null,
      });
    },
    async (url) => {
      const result = await verifyPreview({ apiUrl: url, fixture: fixture() });
      assert.ok(requests.some((r) => r.url.includes('stakeKey=owner-key')));
      assert.ok(requests.some((r) => r.body.includes('delegator-key')));
      assert.ok(requests.every((r) => r.method === 'GET' && !r.cookie));
      assert.ok(
        result.checks.some(
          (c) => c.name.includes('forged') && c.status === 'pass',
        ),
      );
      assert.equal(result.accepted, false);
    },
  );
});

test('complete read matrix passes its bounded checks; leaks and inconsistent totals fail', async () => {
  const targets = {
    'private-leak': /^S3 /,
    'duplicate-page': /^S2 /,
    'aggregate-leak': /^S2 /,
    'unavailable-difference': /^S3 /,
  };
  for (const defect of [null, ...Object.keys(targets)]) {
    await server(
      (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const role = req.headers.cookie?.split('=').at(-1) ?? 'anonymous';
        const ids = Array.from(
          { length: { owner: 15, delegator: 14 }[role] ?? 12 },
          (_, i) => i + 1,
        ).reverse();
        const card = (n) => ({
          id: n,
          sharing:
            { 13: 'delegators', 14: 'delegators', 15: 'myself' }[n] ??
            'everyone',
          responseCount: n > 12 ? 1 : 0,
          reactions: {
            like: n > 12 ? 1 : 0,
            thumbsup: 0,
            thumbsdown: 0,
            rocket: 0,
          },
        });
        const single = url.pathname.match(/^\/notes\/(\d+)\/single$/);
        if (single) {
          const n = Number(single[1]);
          if (n === 999 || (n === 15 && role !== 'owner'))
            return reply(
              res,
              {
                message:
                  defect === 'unavailable-difference' && n === 15
                    ? 'private exists'
                    : 'unavailable',
              },
              404,
            );
          if (n > 12 && !['owner', 'delegator'].includes(role))
            return reply(res, {
              status: 'for_delegators',
              author: { drepId: 7 },
              ...(defect === 'private-leak'
                ? { content: 'SECRET_SENTINEL' }
                : {}),
            });
          return reply(res, card(n));
        }
        let page = ids;
        if (url.pathname === '/notes/all') {
          const cursor = Number(url.searchParams.get('currentNoteCursor'));
          if (cursor)
            page = ids.filter((n) =>
              url.searchParams.get('request') === 'after'
                ? n > cursor
                : n < cursor,
            );
          if (url.searchParams.get('request') === 'after')
            page = page.slice(-10);
        } else {
          const cursor = Number(url.searchParams.get('cursor'));
          if (cursor && defect !== 'duplicate-page')
            page = ids.filter((n) => n < cursor);
        }
        const shown = page.slice(0, 10);
        reply(res, {
          notes: shown.map(card),
          total: ids.length,
          delegationCheckFailed: false,
          nextCursor: page.length > 10 ? String(shown.at(-1)) : null,
          numbers: {
            total: ids.length,
            months: [],
            tags: [],
            reactionCount: ids.length - 12,
            responseCount:
              ids.length - 12 + (defect === 'aggregate-leak' ? 1 : 0),
            reactions: {
              like: ids.length - 12,
              thumbsup: 0,
              thumbsdown: 0,
              rocket: 0,
            },
          },
        });
      },
      async (url) => {
        const result = await verifyPreview({
          apiUrl: url,
          fixture: fixture(),
          sessions: {
            nonDelegator: '__Host-session1694=nonDelegator',
            delegator: '__Host-session1694=delegator',
            owner: '__Host-session1694=owner',
          },
        });
        const failed = result.checks.filter((c) => c.status === 'fail');
        if (defect === null) assert.deepEqual(failed, []);
        else {
          assert.ok(failed.length > 0, `must detect ${defect}`);
          for (const check of failed) {
            assert.match(check.name, targets[defect], `${defect} only`);
            assert.equal(check.reason, 'unexpected response');
          }
        }
        assert.equal(result.accepted, false);
        assert.ok(!JSON.stringify(result).includes('SECRET_SENTINEL'));
      },
    );
  }
});
test('global paging follows the reported total past 100 pages', async () => {
  const feed = Array.from({ length: 1005 }, (_, i) => i + 1)
    .filter((n) => ![13, 14, 15].includes(n))
    .reverse();
  await server(
    (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/notes/all')
        return reply(res, { message: 'unavailable' }, 404);
      const cursor = Number(url.searchParams.get('currentNoteCursor'));
      const after = url.searchParams.get('request') === 'after';
      let page = cursor
        ? feed.filter((n) => (after ? n > cursor : n < cursor))
        : feed;
      page = after ? page.slice(-10) : page.slice(0, 10);
      reply(res, {
        notes: page.map((id) => ({ id, sharing: 'everyone' })),
        total: feed.length,
        delegationCheckFailed: false,
      });
    },
    async (url) => {
      const result = await verifyPreview({
        apiUrl: url,
        fixture: { ...fixture(), missing: 5000 },
      });
      const paging = result.checks.find(
        (c) =>
          c.name === 'S1 anonymous global cursor paging in both directions',
      );
      assert.equal(paging?.status, 'pass');
    },
  );
});

test('rejects unsafe origins and malformed session values before sending', async () => {
  for (const apiUrl of [
    'http://example.org',
    'https://user:pass@example.org',
    'https://example.org/?token=x',
  ])
    await assert.rejects(verifyPreview({ apiUrl }));
  await assert.rejects(
    verifyPreview({
      apiUrl: 'https://preview-api.1694.io',
      sessions: { owner: '__Host-session1694=x\r\nAuthorization: secret' },
    }),
  );
});

test('present but invalid fixtures fail before any network request', async () => {
  let requests = 0;
  await server(
    (req, res) => {
      requests++;
      reply(res, { notes: [], total: 0 });
    },
    async (url) => {
      for (const invalid of [null, false, 0, ''])
        await assert.rejects(verifyPreview({ apiUrl: url, fixture: invalid }));
      assert.equal(requests, 0);
    },
  );
});
