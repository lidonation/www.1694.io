import { describe, expect, test } from 'vitest';
import { catalogue } from '../../../../packages/agent-tools/src/catalogue';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { ToolError } from '../../../../packages/agent-tools/src/tool-error';
// Recorded from api.1694.io on 26 December 2026. The stake addresses were
// kept, to prove they never pass.
import recorded from './fixtures/civicResponses.json';
import { run, siteUrl } from './runRecorded';

const { events, delegations, notes, ballots, project } = recorded;
const page = `${siteUrl}/cardano-governance-pulse`;
const read = (input: object, answer: unknown) =>
  run('get_activity', input, { 'misc/activity': answer });
const fits = (result: unknown) =>
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(
    MAX_RESULT_CHARACTERS,
  );
type Shown = { events: Record<string, unknown>[]; nextCursor?: string };

describe('get_activity', () => {
  test('gives votes with their DRep and action, and resumes after the last one shown', async () => {
    const { result, requests } = await read({}, events);
    fits(result);
    expect(requests).toEqual([{ path: 'misc/activity', query: { limit: 7 } }]);
    const { events: shown, nextCursor } = result as unknown as Shown;
    expect(shown[0]).toEqual({
      at: '2026-12-26T08:44:40Z',
      kind: 'vote',
      drep: {
        id: events.items[0].drep?.id,
        name: 'Rob Ariano | Nightlane',
        verified: true,
      },
      vote: 'yes',
      hasRationale: true,
      actionId: events.items[0].action?.id,
      title:
        'REVISED PROPOSAL: Withdraw ₳1,917,224 for Mithril maintenance for Q1 2027.',
    });
    expect(shown.length).toBeLessThan(events.items.length);
    expect(nextCursor).toBe(events.items[shown.length - 1].cursor);
  });

  test('never names a delegator', async () => {
    const { result } = await read({}, delegations);
    fits(result);
    expect(result).toMatchObject({ url: page, epoch: 676 });
    const { events: shown, nextCursor } = result as unknown as Shown;
    expect(shown).toHaveLength(7);
    expect(nextCursor).toBe(delegations.nextCursor);
    expect(delegations.items.every(({ stakeAddress }) => stakeAddress)).toBe(
      true,
    );
    expect(JSON.stringify(result)).not.toContain('stake1');
  });

  test('gives notes, surveys, ballots and donations their own fields', async () => {
    const [note] = ((await read({ kind: 'notes' }, notes)).result as
      Shown | undefined)!.events;
    expect(note).toMatchObject({
      kind: 'note',
      noteId: 1,
      title: 'Back on the pony',
    });
    const [ballot] = ((await read({}, ballots)).result as Shown | undefined)!
      .events;
    expect(ballot).toMatchObject({
      kind: 'budget_ballot',
      title: 'Cardano Budget 2026',
      proposalsVoted: 10,
      proposals: 69,
    });
    const response = events.items.find(({ kind }) => kind === 'poll_response')!;
    const donation = {
      ...delegations.items[0],
      kind: 'treasury_donation',
      drep: null,
      donationLovelace: '92100000',
    };
    const payout = {
      ...delegations.items[0],
      kind: 'treasury_movement',
      drep: null,
      treasury: {
        event: 'paid',
        txHash: 'c'.repeat(64),
        amounts: [{ asset: 'USDM', amount: '190000' }],
        milestones: 3,
        sources: [{ name: 'Ledger maintenance', actions: [] }],
      },
    };
    const unnamed = {
      ...payout,
      treasury: { ...payout.treasury, amounts: [], unknownTokens: 2 },
    };
    const other = await read(
      {},
      {
        ...events,
        items: [response, donation, payout, unnamed],
        nextCursor: null,
      },
    );
    expect(other.result).toMatchObject({
      events: [
        {
          kind: 'survey_response',
          surveyId: `${response.poll?.txHash}/${response.poll?.index}`,
        },
        { kind: 'treasury_donation', amountAda: '92.1' },
        {
          kind: 'treasury_movement',
          treasuryEvent: 'paid',
          title: 'Ledger maintenance',
          amounts: [{ asset: 'USDM', amount: '190000' }],
          transactionId: 'c'.repeat(64),
        },
        { kind: 'treasury_movement', unknownTokens: 2 },
      ],
    });
    // An empty list would read as a payment of nothing.
    expect(
      (other.result as { events: object[] }).events.at(-1),
    ).not.toHaveProperty('amounts');
    // The other tools take these IDs as they are.
    const { surveyId } = (other.result as unknown as Shown).events[0];
    for (const [tool, id] of [
      ['get_survey', surveyId],
      ['get_note', note.noteId],
    ] as const)
      expect(
        catalogue.find(({ name }) => name === tool)?.input.safeParse({ id }),
      ).toMatchObject({ success: true });
    // The recorded survey has no title, and says nothing rather than "".
    expect((other.result as unknown as Shown).events[0]).not.toHaveProperty(
      'title',
    );
    expect(other.result).not.toHaveProperty('nextCursor');
  });

  test('tells payments before governance from treasury movements', async () => {
    const old = {
      ...delegations.items[0],
      kind: 'treasury_before_governance',
      drep: null,
    };
    const transfer = {
      event: 'transfer',
      id: 'mir-treasury-374-transfer',
      epoch: 374,
      lovelace: '33901607403799',
      purpose: null,
      transactions: ['b'.repeat(64)],
    };
    const items = [
      { ...old, beforeGovernance: { event: 'certificates_ended' } },
      { ...old, beforeGovernance: transfer },
      { ...old, beforeGovernance: { ...transfer, purpose: 'Fund 9' } },
    ];
    const { result } = await read({}, { ...events, items, nextCursor: null });
    const [ended, unconfirmed, confirmed] = (result as unknown as Shown).events;
    expect(ended).toMatchObject({
      kind: 'before_governance',
      title: 'End of MIR certificates',
    });
    expect(ended).not.toHaveProperty('amountAda');
    expect(unconfirmed).toMatchObject({
      kind: 'before_governance',
      title:
        'Treasury transfer approved by genesis keys, purpose not confirmed',
      amountAda: '33901607.403799',
      transactionId: 'b'.repeat(64),
    });
    expect(confirmed).toMatchObject({ title: 'Fund 9' });
  });

  test('sends the filters, and links to the page with the same ones', async () => {
    const drepId = events.items[0].drep!.id;
    const actionId = events.items[0].action!.id;
    const both = await read({ drepId, actionId, cursor: 'abc' }, events);
    expect(both.requests[0].query).toEqual({
      category: 'va',
      drep: drepId,
      action: actionId,
      cursor: 'abc',
      limit: 7,
    });
    fits(both.result);
    expect(both.result?.url).toBe(
      `${page}?category=va&drep=${drepId}&action=${actionId}`,
    );
    // The other tools take a transaction with its index too.
    const reference = `${'a'.repeat(64)}#1`;
    expect((await read({ actionId: reference }, events)).result?.url).toBe(
      `${page}?category=va&action=${'a'.repeat(64)}%231`,
    );
    const surveys = await read({ kind: 'surveys' }, events);
    expect(surveys.requests[0].query).toMatchObject({ category: 'p' });
    expect(
      (await read({ kind: 'notes', actionId }, events)).outcome,
    ).toMatchObject({ status: 'error', error: { code: 'invalid_input' } });
  });

  test('says when delegations are missing, and never answers with an empty list for it', async () => {
    const partial = { ...events, unavailable: ['delegations'] };
    expect((await read({}, partial)).result).toMatchObject({
      unavailable: ['delegations'],
    });
    const nothing = { ...partial, items: [], nextCursor: null };
    expect((await read({}, nothing)).outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
    const quiet = { ...nothing, unavailable: undefined };
    expect((await read({}, quiet)).result).toMatchObject({ events: [] });
    expect((await run('get_activity', {})).outcome.status).toBe('error');
  });

  test('an unknown DRep or action is not found, instead of having no events', async () => {
    const drepId = events.items[0].drep!.id;
    const actionId = events.items[0].action!.id;
    const nothing = { ...events, items: [], nextCursor: null };
    const answers = {
      'misc/activity': nothing,
      [`dreps/${drepId}/voter`]: {},
      [`governance-actions/${actionId}`]: {},
    };
    const input = { drepId, actionId };
    const quiet = await run('get_activity', input, answers);
    expect(quiet.result).toMatchObject({ events: [] });
    expect(quiet.requests).toHaveLength(3);
    for (const path of [
      `dreps/${drepId}/voter`,
      `governance-actions/${actionId}`,
    ])
      expect(
        (
          await run('get_activity', input, {
            ...answers,
            [path]: new ToolError('not_found'),
          })
        ).outcome,
      ).toEqual({ status: 'not_found' });
    // The end of a list that had events needs no check.
    const end = await read({ drepId, cursor: 'abc' }, nothing);
    expect(end.result).toMatchObject({ events: [] });
    expect(end.requests).toHaveLength(1);
    expect((await read({ drepId: 'drep1typo' }, events)).outcome).toMatchObject(
      { status: 'error', error: { code: 'invalid_input' } },
    );
  });

  test('an automatic option has delegations only', async () => {
    const drepId = 'drep_always_abstain';
    // Without a category, the API adds survey responses of other people.
    const { result, requests } = await read({ drepId }, delegations);
    expect(requests[0].query).toMatchObject({ category: 'd', drep: drepId });
    expect(result?.url).toBe(`${page}?category=d&drep=${drepId}`);
    for (const filter of [
      { kind: 'surveys' },
      { actionId: events.items[0].action!.id },
    ])
      expect((await read({ drepId, ...filter }, events)).outcome).toMatchObject(
        { status: 'error', error: { code: 'invalid_input' } },
      );
  });

  test('one long event still fits', async () => {
    const [vote] = events.items;
    const title = '"\\\n\u0001'.repeat(100);
    const items = [
      {
        ...vote,
        drep: { id: vote.drep!.id, name: title },
        action: { ...vote.action, title },
        cursor: 'c'.repeat(400),
      },
      ...events.items.slice(1),
    ];
    const { outcome, result } = await read(
      { drepId: vote.drep!.id, actionId: vote.action!.id },
      { ...events, items },
    );
    expect(outcome.status).toBe('ok');
    fits(result);
  });
});

describe('get_project_status', () => {
  test('reads the summary, not the full list', async () => {
    const { result, requests } = await run(
      'get_project_status',
      {},
      { 'project-activity/summary': project },
    );
    expect(requests.map(({ path }) => path)).toEqual([
      'project-activity/summary',
    ]);
    fits(result);
    expect(result).toMatchObject({
      url: `${siteUrl}/roadmap`,
      updatedAt: '2026-12-26T11:40:00.052Z',
      last90Days: { newFeatures: 144, fixes: 133 },
      openWork: 126,
      finishedPerWeek: [2, 17, 116, 111],
    });
    expect((result?.latest as object[])[1]).toEqual({
      kind: 'new',
      title: 'Add budget proposal tools',
      finishedOn: '2026-12-26',
      sourceUrl:
        'https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/1684',
    });
  });

  test('a copy that is not ready is an error', async () => {
    expect((await run('get_project_status', {})).outcome).toMatchObject({
      status: 'error',
      error: { code: 'unavailable' },
    });
  });
});
