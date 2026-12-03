import { readFileSync } from 'node:fs';
const base = JSON.parse(
  readFileSync(
    new URL('../cypress/fixtures/proposal-detail.json', import.meta.url),
    'utf8',
  ),
);
const groups = JSON.parse(
  readFileSync(
    new URL(
      '../../backend/src/funding-groups/data/catalogue.json',
      import.meta.url,
    ),
    'utf8',
  ),
).groups;
const deferred = JSON.parse(
  readFileSync(
    new URL(
      '../../backend/src/funding-groups/data/deferred-cycles.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
function fixture(id) {
  const value = structuredClone(base);
  value.data.id = id;
  const groupIndex = { 206: 2, 207: 1, 208: 3 }[id] ?? 0;
  value.record.group = structuredClone(groups[groupIndex]);
  value.record.cycle.state = ['202', '203', '209'].includes(id)
    ? 'closed'
    : 'open';
  if (id === '206')
    value.record.roundReportedFigures = deferred.find(
      (c) => c.groupSlug === 'cardano-builder-dao' && c.slug === 'round-1',
    ).reportedFigures;
  if (id === '209') {
    value.data = null;
    value.record.historicalPoll = {
      passed: true,
      submitted: 194,
      passedCount: 40,
      closedAt: '2025-05-05T23:59:00Z',
      respondingStake: 'More than 3.8 billion ADA',
      sourceName: 'Sample source for historical state',
      sourceUrl: 'https://example.com',
      readAt: '2026-11-19',
    };
  }
  return value;
}
function tally(id) {
  const side = {
    count: 11,
    powerAda: '1234567890.123456',
    sharePercent: '62.5000',
    unknownPowerCount: 1,
  };
  return {
    proposalId: id,
    pollId: '4',
    state: { 202: 'final', 203: 'pending' }[id] ?? 'live',
    snapshot: id === '202' ? 'close-600' : null,
    totalPowerAda: '2000000000.123456',
    shareBasis: 'known_power',
    yes: side,
    no: {
      ...side,
      count: 7,
      powerAda: '765432109.12',
      sharePercent: '12.5000',
    },
    responders: [
      {
        id: 'one',
        drepId: 'drep1' + 'x'.repeat(80),
        vote: true,
        createdAt: '2026-11-19T12:00:00Z',
        powerAda: '1.123456',
        sharePercent: '5.1234',
      },
      {
        id: 'two',
        drepId: 'retained-withdrawn-drep',
        vote: false,
        withdrawn: true,
        createdAt: null,
        powerAda: null,
        sharePercent: null,
      },
    ],
  };
}

export function decisionFixtureResponse(path) {
  const match = /^\/actions-proposals\/(20[1-9])(?:\/(poll\/tally))?$/.exec(
    path,
  );
  if (!match) return undefined;
  const [, id, poll] = match;
  let status = 200;
  if (poll && id === '204') status = 503;
  else if (poll && id === '205') status = 404;
  return {
    status,
    body: poll ? tally(id) : fixture(id),
  };
}
