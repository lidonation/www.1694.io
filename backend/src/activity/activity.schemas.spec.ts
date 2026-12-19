import { describe, it, expect } from 'vitest';
import {
  activityFiguresSchema,
  activityQuerySchema,
  activityHeadSchema,
  activityPageSchema,
  activityScope,
  activityGroupDaySchema,
  activityItemSchema,
} from './activity.schemas';
import { encodeActivityCursor, decodeActivityCursor } from './activity.cursor';

describe('activity request contract', () => {
  it('defaults to seven raw events and clamps oversized limits', () => {
    expect(activityQuerySchema.parse({})).toMatchObject({
      limit: 7,
      groupSmallDelegations: false,
      loadDirection: 'older',
    });
    expect(activityQuerySchema.parse({ limit: '1000' }).limit).toBe(100);
  });
  it.each([
    { limit: '0' },
    { limit: '1.5' },
    { limit: ['7', '8'] },
    { minDelegationAda: '-1' },
    { minDelegationAda: 'NaN' },
    { minDelegationAda: '0.0000001' },
    { minDelegationAda: '1e3' },
    { groupSmallDelegations: 'yes' },
    { loadDirection: 'sideways' },
    { cursor: 'bad' },
    { cursor: 'x', at: 'y' },
  ])('rejects malformed input %j', (input) => {
    expect(activityQuerySchema.safeParse(input).success).toBe(false);
  });
  it('normalizes amount without losing lovelace precision', () => {
    expect(
      activityQuerySchema.parse({ minDelegationAda: '500.000000' })
        .minDelegationAda,
    ).toBe('500000000');
    expect(
      activityQuerySchema.parse({ minDelegationAda: '0.000001' })
        .minDelegationAda,
    ).toBe('1');
  });
  it('requires a head cursor', () =>
    expect(activityHeadSchema.safeParse({}).success).toBe(false));
  it('roundtrips microseconds and rejects corrupt/incompatible cursors', () => {
    const position = {
      time: '1795600000000001',
      kind: 'vote' as const,
      id: '123',
    };
    const scope = 'raw:all';
    const token = encodeActivityCursor(position, scope);
    expect(decodeActivityCursor(token, scope)).toEqual(position);
    expect(() => decodeActivityCursor(token, 'grouped:all')).toThrow();
    for (const bad of [
      token + '=',
      token + '!',
      '',
      Buffer.from('{}').toString('base64url'),
      encodeActivityCursor({ ...position, time: '1e9' }, scope),
    ]) {
      expect(() => decodeActivityCursor(bad, scope)).toThrow();
    }
  });
});

describe('activity response contract', () => {
  const token = encodeActivityCursor(
    { time: '1', kind: 'vote', id: '1' },
    'raw:all',
  );
  const item = {
    time: '1',
    kind: 'vote',
    id: '1',
    cursor: token,
    timestamp: '2026-11-25T10:00:00.000002Z',
    epoch: 650,
    drep: null,
    vote: 'yes',
    action: { id: 'a', title: null, type: null },
  };
  const page = {
    items: [item],
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: 1,
    updatedGroups: [],
    headCursor: token,
  };
  it('accepts legacy and enriched fields without requiring them', () => {
    expect(activityPageSchema.parse(page).items[0]).toEqual(item);
    const enriched = {
      ...page,
      chainEpoch: 650,
      items: [
        {
          ...item,
          action: { ...item.action, status: 'ratified' },
          rationale: { url: 'ipfs://anchor', hash: null },
        },
        { ...item, kind: 'note', preview: '😀'.repeat(280) },
      ],
    };
    expect(activityPageSchema.parse(enriched)).toEqual(enriched);
    expect(
      activityPageSchema.parse({ ...page, chainEpoch: null }),
    ).toHaveProperty('chainEpoch', null);
  });
  it('rejects oversized previews and invalid epochs', () => {
    expect(
      activityPageSchema.safeParse({
        ...page,
        items: [{ ...item, preview: 'x'.repeat(281) }],
      }).success,
    ).toBe(false);
    for (const chainEpoch of [-1, 1.5, '650', NaN])
      expect(
        activityPageSchema.safeParse({ ...page, chainEpoch }).success,
      ).toBe(false);
  });
});

describe('Pulse filter scope', () => {
  it('parses all filters and normalizes category order and repetitions', () => {
    const parse = (input: unknown) => activityQuerySchema.parse(input);
    const filtered = parse({
      category: 'n,va,n',
      type: 'info_action',
      drep: 'drep1',
      action: 'action1',
    });
    expect(filtered).toMatchObject({
      category: ['n', 'va'],
      type: 'info_action',
      drep: 'drep1',
      action: 'action1',
    });
    expect(activityScope(filtered)).toBe(
      activityScope(
        parse({
          category: 'va,n',
          type: 'info_action',
          drep: 'drep1',
          action: 'action1',
        }),
      ),
    );
    expect(activityScope(parse({ category: 'va,d,n,p,b' }))).toBe(
      activityScope(parse({})),
    );
    // Polls alone and budget ballots alone are distinct views.
    expect(parse({ category: 'b,p' }).category).toEqual(['b', 'p']);
    expect(activityScope(parse({ category: 'b' }))).not.toBe(
      activityScope(parse({ category: 'p' })),
    );
    expect(activityScope(parse({ category: 'va,d,n,p' }))).not.toBe(
      activityScope(parse({})),
    );
    for (const input of [
      { category: 'wat' },
      { category: '' },
      { type: 'wat' },
      { drep: '' },
      { action: ['a', 'b'] },
    ])
      expect(activityQuerySchema.safeParse(input).success).toBe(false);
    const token = encodeActivityCursor(
      { time: '1', kind: 'vote', id: '1' },
      activityScope(filtered),
    );
    expect(() =>
      decodeActivityCursor(token, activityScope(parse({}))),
    ).toThrow();
  });
});

describe('Pulse group day validation', () => {
  it.each(['0000-01-01', '2026-02-29', '2026-02-30', '2026-1-01', 'garbage'])(
    'rejects invalid date %s',
    (day) => expect(activityGroupDaySchema.safeParse(day).success).toBe(false),
  );
  it('accepts leap days', () =>
    expect(activityGroupDaySchema.parse('2028-02-29')).toBe('2028-02-29'));
});

describe('activity epoch figures contract', () => {
  const figures = {
    epoch: 650,
    sourceUpdatedAt: null,
    votes: { total: 12, yes: 8, no: 2, abstain: 2 },
    delegations: { count: 20, dreps: 7, lovelace: '9007199254740993000' },
    notes: { count: 4, dreps: 4 },
  };
  it('keeps exact lovelace strings and permits an empty epoch freshness', () => {
    expect(activityFiguresSchema.parse(figures)).toEqual(figures);
    expect(
      activityFiguresSchema.parse({
        ...figures,
        sourceUpdatedAt: '2026-11-25T10:00:00.000Z',
      }).sourceUpdatedAt,
    ).toBe('2026-11-25T10:00:00.000Z');
  });
  it.each([
    { epoch: -1 },
    { sourceUpdatedAt: 'not a time' },
    { votes: { total: 13, yes: 8, no: 2, abstain: 2 } },
    { notes: { count: 4, dreps: 5 } },
    { delegations: { count: 20, dreps: 21, lovelace: '1' } },
    { delegations: { count: 20, dreps: 7, lovelace: 9007199254740992 } },
    { delegations: { count: 20, dreps: 7, lovelace: '-1' } },
  ])('rejects invalid or inconsistent figures %j', (change) => {
    expect(
      activityFiguresSchema.safeParse({ ...figures, ...change }).success,
    ).toBe(false);
  });
});

describe('budget ballot activity items', () => {
  const item = {
    time: '1749729600000000',
    kind: 'budget_ballot_vote',
    id: `ballot2025:hex:${'ab'.repeat(28)}`,
    cursor: 'c',
    timestamp: '2025-06-12T12:00:00.000000Z',
    epoch: 556,
    drep: { id: 'drep1x', name: null },
    ballot: {
      id: 'ballot2025',
      title: '2025 Cardano Budget',
      href: '/cardano-governance-proposals?group=intersect&cycle=2025',
      voted: 142,
      total: 194,
    },
  };
  it('validates the new kind with its ballot summary', () => {
    expect(activityItemSchema.parse(item)).toEqual(item);
  });
  it('rejects a negative proposal count', () => {
    expect(
      activityItemSchema.safeParse({
        ...item,
        ballot: { ...item.ballot, voted: -1 },
      }).success,
    ).toBe(false);
  });
});
