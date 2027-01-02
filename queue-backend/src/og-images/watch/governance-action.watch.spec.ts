import { describe, expect, it, vi } from 'vitest';
import {
  BUDGET_PROPOSAL_OG_THROTTLE_MS,
  FUNDED_ENTITY_OG_THROTTLE_MS,
  GOVERNANCE_ACTION_OG_THROTTLE_MS,
} from '../queue';
import {
  actionPrint,
  backendWatchedActionReader,
  governanceActionWatch,
  type WatchedAction,
} from './governance-action.watch';
import { watchHarness } from './og-watch.fixture';

const ID = 'gov_action1aaa';
const TX = 'a'.repeat(64);

const action = (
  yes = 62.4,
  overrides: Partial<WatchedAction> = {},
): WatchedAction => ({
  id: ID,
  title: null,
  type: 'treasury-withdrawal',
  status: 'voting',
  lifecycle: { ratification: null, enactment: null, expiry: null, drop: null },
  votes: {
    tallyState: 'open',
    votingBodies: ['drep'],
    tallies: [
      {
        body: 'drep',
        yesPercentage: yes,
        threshold: 67,
        fallbackThreshold: null,
        seatedYes: null,
        membersSeated: null,
      },
    ],
  },
  identity: { txHash: TX, certIndex: 0 },
  origin: { proposals: [] },
  ...overrides,
});
const noTally = {
  tallyState: 'unavailable',
  votingBodies: [],
  tallies: [],
};

function setup() {
  const world = {
    live: [ID],
    records: new Map([[ID, action()]]),
  };
  const recipients = vi.fn(async (): Promise<string[]> => []);
  const record = vi.fn(async (id: string) => world.records.get(id) ?? null);
  const watch = governanceActionWatch(recipients, {
    liveIds: async () => world.live,
    record,
  });
  const h = watchHarness();
  return { world, recipients, record, h, run: () => h.run(watch) };
}

describe('governance action watch', () => {
  it('only compares what the image prints', () => {
    expect(actionPrint(action(62.4001))).toBe(actionPrint(action(62.4)));
    expect(actionPrint(action(62.5))).not.toBe(actionPrint(action(62.4)));
    const ratified = action(62.4, { status: 'ratified' });
    expect(actionPrint(ratified)).not.toBe(actionPrint(action(62.4)));
    // Late votes no longer move the figures of a decided action.
    expect(actionPrint(ratified)).toBe(
      actionPrint(action(80, { status: 'ratified' })),
    );
  });

  it('queues a render held 15 minutes when a tally moves, once per change', async () => {
    const { world, h, run } = setup();
    await run();
    await run();
    expect(h.taken()).toEqual([]);
    world.records.set(ID, action(70));
    await run();
    await run();
    expect(h.taken()).toEqual([`governance-action/${ID}`]);
    expect(h.delays.get('governance-action')).toBe(
      GOVERNANCE_ACTION_OG_THROTTLE_MS,
    );
  });

  it('queues one last render when an action expires, then stops reading it', async () => {
    const { world, record, h, run } = setup();
    await run();
    world.live = [];
    world.records.set(ID, action(62.4, { status: 'expired' }));
    await run();
    expect(h.taken()).toEqual([`governance-action/${ID}`]);
    record.mockClear();
    await run();
    expect(record).not.toHaveBeenCalled();
  });

  it('keeps watching a closed vote until the chain records its outcome', async () => {
    const { world, h, run } = setup();
    await run();
    // Listed as pending, though its record already reads as expired.
    world.records.set(ID, action(62.4, { status: 'expired' }));
    await run();
    expect(h.taken()).toHaveLength(1);
    await run();
    expect(h.taken()).toEqual([]);
    world.records.set(ID, action(62.4, { status: 'ratified' }));
    await run();
    expect(h.taken()).toEqual([`governance-action/${ID}`]);
  });

  it('redraws tied budget proposals, and paid entities only once enacted', async () => {
    const { world, recipients, h, run } = setup();
    recipients.mockResolvedValue(['guild']);
    const origin = { proposals: [{ id: 'proposal-1' }] };
    world.records.set(ID, action(62.4, { origin }));
    await run();
    world.records.set(ID, action(70, { origin }));
    await run();
    expect(h.taken()).toEqual([
      `governance-action/${ID}`,
      'budget-proposal/proposal-1',
    ]);
    expect(recipients).not.toHaveBeenCalled();
    world.live = [];
    world.records.set(ID, action(70, { origin, status: 'enacted' }));
    await run();
    expect(recipients).toHaveBeenCalledExactlyOnceWith(`${TX}#0`);
    expect(h.taken()).toEqual([
      `governance-action/${ID}`,
      'budget-proposal/proposal-1',
      `governance-action-work/${ID}`,
      'funded-entity/guild',
    ]);
    expect(h.delays.get('budget-proposal')).toBe(
      BUDGET_PROPOSAL_OG_THROTTLE_MS,
    );
    expect(h.delays.get('funded-entity')).toBe(FUNDED_ENTITY_OG_THROTTLE_MS);
  });

  it('fails on a tally the gateway could not read and compares it with the last one later', async () => {
    const { world, h, run } = setup();
    await run();
    world.records.set(ID, action(0, { votes: noTally }));
    await expect(run()).rejects.toThrow('1 governance-action records');
    world.records.set(ID, action());
    await run();
    expect(h.taken()).toEqual([]);
    world.records.set(ID, action(0, { votes: noTally }));
    await expect(run()).rejects.toThrow();
    world.records.set(ID, action(70));
    await run();
    expect(h.taken()).toEqual([`governance-action/${ID}`]);
  });

  it('still draws the other actions when one record cannot be read, and keeps that one', async () => {
    const { world, record, h, run } = setup();
    const other = 'gov_action1bbb';
    world.live = [ID, other];
    world.records.set(other, action(50, { id: other }));
    await run();
    world.records.set(ID, action(70)).set(other, action(60, { id: other }));
    record.mockRejectedValueOnce(new Error('answered 500'));
    await expect(run()).rejects.toThrow(`${ID} (answered 500)`);
    expect(h.taken()).toEqual([`governance-action/${other}`]);
    await run();
    expect(h.taken()).toEqual([`governance-action/${ID}`]);
  });

  it('forgets an action the chain no longer has', async () => {
    const { world, h, run } = setup();
    await run();
    world.live = [];
    world.records.clear();
    expect(await run()).toMatchObject({ watched: 0, queued: 0 });
    expect(h.taken()).toEqual([]);
  });

  it('reads the record from the backend and throws when it cannot', async () => {
    const respond = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status });
    const fetcher = vi.fn(async () => respond(200, action()));
    const reader = backendWatchedActionReader(() => 'http://backend', fetcher);
    await expect(reader.record(ID)).resolves.toMatchObject({
      identity: { txHash: TX, certIndex: 0 },
      origin: { proposals: [] },
    });
    fetcher.mockResolvedValueOnce(respond(503, {}));
    await expect(reader.record(ID)).rejects.toThrow('503');
    fetcher.mockResolvedValueOnce(respond(503, {}));
    await expect(reader.liveIds()).rejects.toThrow('503');
  });
});
