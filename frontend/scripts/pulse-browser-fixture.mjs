import { setTimeout as delay } from 'node:timers/promises';
import {
  pulseFixtureFigures,
  pulseFixtureIndex,
  pulseFixtureItem,
  pulseFixturePage,
} from '../src/tests/fixtures/pulse.ts';

export function createPulseBrowserFixture() {
  const requests = [];
  let live = 0;
  let fail = '';
  let groupCount = 0;
  let figuresError = false;
  let figuresDelay = 0;
  let epoch = 594;
  const handle = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'OPTIONS') return res.end();
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/__pulse') {
      if (req.method === 'POST') {
        // Mounted in every shard's shared CI API: bound and validate the
        // control body so one bad request cannot stall or crash the fixture.
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) {
            res.statusCode = 413;
            return res.end('{}');
          }
        }
        let state;
        try {
          state = JSON.parse(body || '{}');
        } catch {
          state = null;
        }
        if (!state || typeof state !== 'object' || Array.isArray(state)) {
          res.statusCode = 400;
          return res.end('{}');
        }
        if (state.browserError)
          console.error('BROWSER ERROR', JSON.stringify(state.browserError));
        live = state.live ?? live;
        fail = state.fail ?? '';
        groupCount = state.groupCount ?? groupCount;
        figuresError = state.figuresError ?? figuresError;
        figuresDelay = state.figuresDelay ?? figuresDelay;
        epoch = state.epoch ?? epoch;
        if (state.reset) {
          live = 0;
          figuresError = false;
          figuresDelay = 0;
          epoch = 594;
          groupCount = 0;
          requests.length = 0;
        }
      }
      return res.end(JSON.stringify({ requests, live }));
    }
    requests.push({
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    const query =
      url.searchParams.get('s') ?? url.searchParams.get('query') ?? '';
    if (url.pathname.endsWith('/dreps'))
      return res.end(
        JSON.stringify({
          data: /alice|ada|drep1alice/i.test(query)
            ? [
                {
                  view: 'drep1alice',
                  given_name:
                    'Ada Lovelace with a deliberately long representative name',
                },
              ]
            : [],
        }),
      );
    if (url.pathname.endsWith('/proposals'))
      return res.end(
        JSON.stringify(
          [
            { id: 'action1', title: 'Improve the constitution' },
            { id: 'emptyaction', title: 'Action without activity' },
          ].filter(
            (x) =>
              x.id === query ||
              x.title.toLowerCase().includes(query.toLowerCase()),
          ),
        ),
      );
    const scoped = (page) => {
      if (url.searchParams.get('action') === 'emptyaction')
        return {
          ...page,
          items: [],
          epochs: [],
          nextCursor: null,
          prevCursor: null,
          count: 0,
        };
      if (url.searchParams.has('type') || url.searchParams.has('action'))
        return {
          ...page,
          items: page.items.map((x) => ({
            ...x,
            kind: 'vote',
            vote: 'yes',
            action: {
              id: 'action1',
              title: 'Improve the constitution',
              type: 'info_action',
            },
          })),
        };
      if (url.searchParams.get('category') === 'va')
        return {
          ...page,
          items: [],
          nextCursor: null,
          prevCursor: null,
          count: 0,
        };
      return page;
    };
    const group = {
      ...pulseFixtureItem(0),
      kind: 'delegation_group',
      id: '2026-07-07',
      day: '2026-07-07',
      count: url.searchParams.has('drep') ? 5 : groupCount,
      drepCount: url.searchParams.has('drep') ? 1 : 9,
      amountAda: '4200.25',
      drep: null,
    };
    if (url.pathname.endsWith('/misc/activity/groups/2026-07-07')) {
      if (fail === 'group') {
        fail = '';
        res.statusCode = 503;
        return res.end('{}');
      }
      const offset = Number(url.searchParams.get('cursor') ?? 0);
      const total = url.searchParams.has('drep') ? 5 : groupCount;
      const to = Math.min(offset + 10, total);
      return res.end(
        JSON.stringify({
          items: Array.from({ length: to - offset }, (_, i) => ({
            ...pulseFixtureItem(i),
            kind: 'delegation',
            id: String(offset + i),
            stakeAddress: `stake_test_${offset + i}`,
            amountAda: '123.5',
            drep: {
              id: url.searchParams.get('drep') ?? (i % 2 ? 'bob' : 'alice'),
              name: i % 2 ? null : 'Alice',
            },
          })),
          nextCursor: to < total ? String(to) : null,
        }),
      );
    }
    if (url.pathname.endsWith('/misc/activity/figures')) {
      if (figuresDelay) await delay(figuresDelay);
      if (figuresError) {
        res.statusCode = 503;
        return res.end('{}');
      }
      return res.end(JSON.stringify(pulseFixtureFigures(epoch, live)));
    }
    if (url.pathname.endsWith('/misc/activity/head')) {
      if (fail === 'head') {
        res.statusCode = 503;
        return res.end('{}');
      }
      const previous = Number(
        url.searchParams.get('cursor')?.split(':')[1] ?? live,
      );
      const items = Array.from(
        { length: Math.max(0, live - previous) },
        (_, i) => pulseFixtureItem(-live + i),
      );
      return res.end(
        JSON.stringify(
          scoped({
            ...pulseFixturePage(0, 'older', false, live),
            figures: pulseFixtureFigures(epoch, live),
            items,
            count: items.length,
            updatedGroups: groupCount ? [group] : [],
            headCursor: `head:${live}`,
            nextCursor: null,
            prevCursor: null,
          }),
        ),
      );
    }
    if (url.pathname.endsWith('/misc/activity')) {
      if (groupCount)
        return res.end(
          JSON.stringify({
            ...pulseFixturePage(),
            items: [group],
            nextCursor: null,
            prevCursor: null,
            count: 1,
          }),
        );

      const direction = url.searchParams.get('loadDirection') ?? 'older';
      if (fail === direction) {
        fail = '';
        res.statusCode = 503;
        return res.end('{}');
      }
      const cursor = url.searchParams.get('cursor');
      const at = url.searchParams.get('at');
      return res.end(
        JSON.stringify(
          scoped(
            pulseFixturePage(
              cursor || at ? pulseFixtureIndex(cursor || at) : -live,
              direction,
              !!cursor,
              live,
            ),
          ),
        ),
      );
    }
    if (url.pathname.endsWith('/epochs/latest/parameters'))
      return res.end(JSON.stringify({ epoch: 594 }));
    if (url.pathname.endsWith('/misc/epochs/first'))
      return res.end(JSON.stringify({ no: 0, start_time: 1506203091 }));
    res.statusCode = url.pathname.endsWith('/auth/session') ? 401 : 404;
    res.end('{}');
  };
  return {
    handle,
    requests,
    setGroupCount: (value) => {
      groupCount = value;
    },
  };
}
