import { describe, expect, test } from 'vitest';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded on 26 December 2026 from api.1694.io; the answers for a chosen and
// for an unknown round from preview-api.1694.io. Fields no tool reads were cut.
import recorded from './fixtures/fundingGroupResponses.json';
import { run, siteUrl } from './runRecorded';

const page = `${siteUrl}/cardano-mbos-groups`;
const summaryOf = (round: string) =>
  `funding-groups/intersect/cycles/${round}/summary`;
const routes = {
  'funding-groups': recorded.groups,
  'funding-groups/intersect': recorded.detail,
  [summaryOf('cardano-budget-2026')]: recorded.summary,
  [summaryOf('2025-cardano-budget')]: recorded.closedSummary,
};
const get = (input: Record<string, unknown> = {}, answers = {}) =>
  run('get_funding_group', input, { ...routes, ...answers });
const refusal = (message: string) => ({
  status: 'error',
  error: { code: 'invalid_input', message: expect.stringContaining(message) },
});

describe('get_funding_group', () => {
  test('lists the groups when none is named', async () => {
    const { result, requests } = await get();
    expect(result).toMatchObject({ url: page, total: 5, page: 1, pages: 1 });
    expect(result?.groups).toMatchObject(
      recorded.groups.entries.map(({ slug, name, fundingModel }) => ({
        group: slug,
        name,
        fundingModel,
      })),
    );
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(
      MAX_RESULT_CHARACTERS,
    );
  });

  test('describes a group and its main round', async () => {
    const { result } = await get({ group: 'Intersect' });
    expect(result).toMatchObject({
      url: `${page}/intersect?cycle=cardano-budget-2026`,
      group: 'intersect',
      entity: 'intersect',
      fundingModel: 'per-proposal',
      decidedBy: 'drep-poll',
      round: {
        round: 'cardano-budget-2026',
        figures: {
          onChain: 11,
          outcome: { enacted: 10, notRatified: 1, inVoting: 0 },
        },
        notKnown: expect.arrayContaining(['submitted']),
      },
    });
    expect(result?.rounds).toHaveLength(6);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(
      MAX_RESULT_CHARACTERS,
    );
  });

  test('gives the figures of a chosen round, with their sources', async () => {
    const { result, requests } = await get(
      { group: 'intersect', round: '2025-cardano-budget' },
      { 'funding-groups/intersect': recorded.closedDetail },
    );
    expect(requests[1].query).toEqual({ cycle: '2025-cardano-budget' });
    expect(result?.round).toMatchObject({
      figures: {
        submitted: 194,
        onChain: 39,
        awardedAda: '270531507',
        distributedAda: '215562262.83',
        returnedAda: '23063600',
      },
      sources: expect.arrayContaining([
        {
          name: 'Koios chain snapshot',
          readAt: '2026-11-19',
          basis: 'measured',
        },
      ]),
    });
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(
      MAX_RESULT_CHARACTERS,
    );
  });

  test('figures nobody imported are not known, never zero', async () => {
    const { result } = await get(
      { group: 'intersect' },
      { [summaryOf('cardano-budget-2026')]: recorded.openSummary },
    );
    expect(result?.round).toMatchObject({
      figures: {},
      notKnown: [
        'submitted',
        'requestedAda',
        'requestLimitAda',
        'currentStep',
        'poll',
      ],
    });
  });

  test('gives a lump sum, and tells a failed figure from an unknown one', async () => {
    const source = { name: 'Koios', url: 'https://x', readAt: '2026-11-19' };
    const measured = (value: unknown) => ({ state: 'measured', source, value });
    const { result } = await get(
      { group: 'intersect' },
      {
        [summaryOf('cardano-budget-2026')]: {
          kind: 'lump-sum',
          cards: {
            lumpSum: {
              received: measured('5000000000000'),
              action: measured({ id: 'gov_action1x', enactedOn: '2026-01-01' }),
            },
            awards: {
              made: { state: 'failed', source: null, reason: 'x' },
              applications: { state: 'not published', source, reason: 'x' },
            },
            distribution: { distributed: measured('1500000') },
            returnedToTreasury: {
              state: 'not imported',
              source: null,
              reason: 'x',
            },
          },
        },
      },
    );
    expect(result).toMatchObject({
      round: {
        figures: {
          receivedAda: '5000000',
          action: { id: 'gov_action1x' },
          distributedAda: '1.5',
        },
        notKnown: ['applications', 'returnedAda'],
      },
      unavailable: ['awardsMade'],
    });
  });

  test('still answers when a group has more rounds than fit', async () => {
    const { process } = recorded.closedDetail;
    const cycles = [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...process.cycles[0],
        slug: `another-round-of-grants-${i}`,
      })),
      ...process.cycles,
    ];
    const { outcome, result } = await get(
      { group: 'intersect', round: '2025-cardano-budget' },
      {
        'funding-groups/intersect': {
          ...recorded.closedDetail,
          process: { ...process, cycles },
        },
      },
    );
    expect(outcome.status).toBe('ok');
    expect(result?.round).toMatchObject({
      round: '2025-cardano-budget',
      figures: { awardedAda: '270531507' },
    });
    const shown = (result?.rounds as object[]).length;
    expect(shown).toBeGreaterThan(0);
    expect(result?.roundsLeftOut).toBe(cycles.length - shown);
    const all = await get({ group: 'intersect' });
    expect(all.result).not.toHaveProperty('roundsLeftOut');
  });

  test('fits six groups with long names', async () => {
    const long = 'A "long" name '.repeat(20);
    const entries = Array.from({ length: 6 }, (_, i) => ({
      ...recorded.groups.entries[0],
      slug: `a-group-with-a-long-slug-${i}`,
      name: long,
      kindLabel: long,
      fundingRole: { label: long },
      fundingModel: 'not-applicable',
      defaultCycle: 'a-round-with-a-long-slug-2026',
    }));
    const { outcome, result } = await get(
      {},
      { 'funding-groups': { ...recorded.groups, entries } },
    );
    expect(outcome.status).toBe('ok');
    expect(result?.groups).toHaveLength(6);
  });

  test.each([
    ['open', true, true],
    ['open', false, undefined],
    // As on the page of the group, which warns about an open round only.
    ['closed', true, undefined],
  ])(
    'a round that is %s, stale %s, has stale %s',
    async (state, stale, shown) => {
      const { process } = recorded.detail;
      const { result } = await get(
        { group: 'intersect' },
        {
          'funding-groups/intersect': {
            ...recorded.detail,
            process: {
              ...process,
              cycles: process.cycles.map((cycle) => ({
                ...cycle,
                state,
                stale,
              })),
            },
          },
        },
      );
      expect((result?.round as { stale?: boolean }).stale).toBe(shown);
    },
  );

  test('refuses an unknown group or round and names the known ones', async () => {
    const group = await get({ group: 'nope' });
    expect(group.outcome).toMatchObject(refusal('amaru'));
    const round = await get(
      { group: 'intersect', round: 'nope' },
      { 'funding-groups/intersect': recorded.corrected },
    );
    expect(round.outcome).toMatchObject(refusal('2025-cardano-budget'));
    const alone = await get({ round: 'cardano-budget-2026' });
    expect(alone.outcome).toMatchObject(refusal('group'));
  });

  test.each([
    ['pragma', recorded.noProcess],
    ['amaru', recorded.unconfirmed],
  ])('says why %s has no rounds', async (slug, detail) => {
    const { result } = await get(
      { group: slug },
      { [`funding-groups/${slug}`]: detail },
    );
    expect(result?.noRounds).toBeTruthy();
    expect(result).not.toHaveProperty('round');
    expect(result).not.toHaveProperty('unavailable');
  });

  test.each([null, { kind: 'none-published', title: 'x' }])(
    'says nothing about a decision that is not published',
    async (mechanism) => {
      const { outcome, result } = await get(
        { group: 'intersect' },
        {
          'funding-groups/intersect': {
            ...recorded.detail,
            process: { ...recorded.detail.process, mechanism },
          },
        },
      );
      expect(outcome.status).toBe('ok');
      expect(result).not.toHaveProperty('decidedBy');
    },
  );

  test('names the parts it could not read', async () => {
    const down = new ToolError('unavailable');
    const noFigures = await get(
      { group: 'intersect' },
      { [summaryOf('cardano-budget-2026')]: down },
    );
    expect(noFigures.result).toMatchObject({ unavailable: ['figures'] });
    const failed = {
      ...recorded.detail,
      process: { status: 'read-failed' },
    };
    const noRounds = await get(
      { group: 'intersect' },
      { 'funding-groups/intersect': failed },
    );
    expect(noRounds.result).toMatchObject({ unavailable: ['rounds'] });
    expect(noRounds.result).not.toHaveProperty('noRounds');
    const chosen = await get(
      { group: 'intersect', round: '2025-cardano-budget' },
      { 'funding-groups/intersect': failed },
    );
    expect(chosen.outcome).toMatchObject({ error: { code: 'unavailable' } });
  });

  test('a failed read of the groups or the group is an error', async () => {
    for (const route of ['funding-groups', 'funding-groups/intersect']) {
      const { outcome } = await get(
        { group: 'intersect' },
        { [route]: new ToolError('unavailable') },
      );
      expect(outcome).toMatchObject({ error: { code: 'unavailable' } });
    }
  });
});
