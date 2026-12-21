import { describe, expect, it, vi } from 'vitest';
import type { GatewayActions } from 'src/governance/gateway-actions';
import type { GatewayVotes } from 'src/governance/gateway-votes';
import {
  actionOgFingerprint,
  GovernanceActionOgWatch,
  planActionOgRenders,
} from './governance-action-og.watch';
import type { BudgetProposalLinks } from './budget-proposal-links';
import type { FundedEntityLinks } from './funded-entity-og.watch';
import type { OgRenderEnqueuer } from './og-render.enqueuer';
import {
  BUDGET_PROPOSAL_OG_THROTTLE_MS,
  FUNDED_ENTITY_OG_THROTTLE_MS,
  GOVERNANCE_ACTION_OG_THROTTLE_MS,
  OG_TYPE_NAMES,
} from './queue';

const HASH = 'a'.repeat(64);
const REF = `${HASH}#0`;
const tally = (yes: number) => ({
  votingBodies: ['drep' as const],
  tallies: [
    {
      body: 'drep' as const,
      yesPercentage: yes,
      threshold: 67,
      seatedYes: null as number | null,
      membersSeated: null as number | null,
    },
  ],
});

const action = (overrides: Record<string, unknown> = {}) => ({
  id: 'gateway-id',
  tx_hash: HASH,
  cert_index: 0,
  enacted_epoch: null,
  ratified_epoch: null,
  expired_epoch: null,
  dropped_epoch: null,
  expiration: 612,
  ...overrides,
});

function setup() {
  const state = {
    open: [action()] as ReturnType<typeof action>[],
    yes: 62.4,
    byIds: new Map<string, ReturnType<typeof action>>(),
  };
  const gateway = {
    openActions: vi.fn(async () => state.open),
    byIds: vi.fn(async () => state.byIds),
    point: vi.fn(async () => ({ epoch: 610, updatedAt: null })),
  };
  const votes = {
    tallies: vi.fn(
      async (refs: string[]) =>
        new Map(refs.map((ref) => [ref, tally(state.yes)])),
    ),
  };
  const enqueuer = { changed: vi.fn(async () => true) };
  const links = { ids: vi.fn(async (): Promise<string[]> => []) };
  const entities = { recipients: vi.fn(async (): Promise<string[]> => []) };
  const watch = new GovernanceActionOgWatch(
    gateway as unknown as GatewayActions,
    votes as unknown as GatewayVotes,
    enqueuer as unknown as OgRenderEnqueuer,
    links as unknown as BudgetProposalLinks,
    entities as unknown as FundedEntityLinks,
  );
  return { state, gateway, votes, enqueuer, links, entities, watch };
}

describe('governance action OG change watch', () => {
  it('names a registered OG type and uses the 15 minute throttle', () => {
    expect(OG_TYPE_NAMES).toContain('governance-action');
    expect(GOVERNANCE_ACTION_OG_THROTTLE_MS).toBe(15 * 60_000);
  });

  it('only fingerprints what the image prints', () => {
    expect(actionOgFingerprint('voting', tally(62.4001))).toBe(
      actionOgFingerprint('voting', tally(62.4)),
    );
    expect(actionOgFingerprint('voting', tally(62.5))).not.toBe(
      actionOgFingerprint('voting', tally(62.4)),
    );
    expect(actionOgFingerprint('ratified')).not.toBe(
      actionOgFingerprint('voting'),
    );
  });

  it('plans nothing on the first run, then new and moved actions, and forgets terminal ones', () => {
    const live = (fingerprint: string) => ({ fingerprint, terminal: false });
    const first = planActionOgRenders(null, new Map([['a', live('1')]]));
    expect(first.changed).toEqual([]);
    const second = planActionOgRenders(
      first.next,
      new Map([
        ['a', live('1')],
        ['b', live('1')],
      ]),
    );
    expect(second.changed).toEqual(['b']);
    const third = planActionOgRenders(
      second.next,
      new Map([
        ['a', live('2')],
        ['b', { fingerprint: 'expired', terminal: true }],
      ]),
    );
    expect(third.changed).toEqual(['a', 'b']);
    expect([...third.next.keys()]).toEqual(['a']);
  });

  it('queues a throttled render when a tally moves, once per change', async () => {
    const { state, enqueuer, watch } = setup();
    await watch.tick();
    expect(enqueuer.changed).not.toHaveBeenCalled();
    await watch.tick();
    expect(enqueuer.changed).not.toHaveBeenCalled();
    state.yes = 70;
    await watch.tick();
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'governance-action',
      expect.stringMatching(/^gov_action1/),
      GOVERNANCE_ACTION_OG_THROTTLE_MS,
    );
  });

  it('queues one final render when an action leaves voting for a terminal state, then stops watching it', async () => {
    const { state, gateway, enqueuer, watch } = setup();
    await watch.tick();
    state.open = [];
    state.byIds = new Map([[REF, action({ expired_epoch: 613 })]]);
    await watch.tick();
    expect(gateway.byIds).toHaveBeenCalledWith([REF]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
    await watch.tick();
    expect(gateway.byIds).toHaveBeenCalledTimes(1);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });

  it('keeps watching a ratified action until it is enacted', async () => {
    const { state, enqueuer, watch } = setup();
    await watch.tick();
    state.open = [];
    state.byIds = new Map([[REF, action({ ratified_epoch: 611 })]]);
    await watch.tick();
    await watch.tick();
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
    state.byIds = new Map([
      [REF, action({ ratified_epoch: 611, enacted_epoch: 612 })],
    ]);
    await watch.tick();
    expect(enqueuer.changed).toHaveBeenCalledTimes(2);
  });

  it('queues every budget proposal tied to a changed action, held one hour', async () => {
    const { state, enqueuer, links, watch } = setup();
    links.ids.mockResolvedValue(['p1', `${HASH}#0`]);
    await watch.tick();
    expect(links.ids).not.toHaveBeenCalled();
    state.yes = 70;
    await watch.tick();
    expect(OG_TYPE_NAMES).toContain('budget-proposal');
    expect(BUDGET_PROPOSAL_OG_THROTTLE_MS).toBe(60 * 60_000);
    expect(links.ids).toHaveBeenCalledWith(REF);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'budget-proposal',
      'p1',
      BUDGET_PROPOSAL_OG_THROTTLE_MS,
    );
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'budget-proposal',
      `${HASH}#0`,
      BUDGET_PROPOSAL_OG_THROTTLE_MS,
    );
    expect(enqueuer.changed).toHaveBeenCalledTimes(3);
  });

  it('queues the entities a withdrawal pays once it is enacted, never before', async () => {
    const { state, enqueuer, entities, watch } = setup();
    entities.recipients.mockResolvedValue(['guild', 'office']);
    await watch.tick();
    state.open = [];
    state.byIds = new Map([[REF, action({ ratified_epoch: 611 })]]);
    await watch.tick();
    expect(entities.recipients).not.toHaveBeenCalled();
    state.byIds = new Map([
      [REF, action({ ratified_epoch: 611, enacted_epoch: 612 })],
    ]);
    await watch.tick();
    expect(entities.recipients).toHaveBeenCalledWith(REF);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'funded-entity',
      'guild',
      FUNDED_ENTITY_OG_THROTTLE_MS,
    );
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'funded-entity',
      'office',
      FUNDED_ENTITY_OG_THROTTLE_MS,
    );
  });

  it('still queues the action image when its entity links cannot be read', async () => {
    const { state, enqueuer, entities, watch } = setup();
    entities.recipients.mockRejectedValueOnce(new Error('network unset'));
    await watch.tick();
    state.open = [];
    state.byIds = new Map([[REF, action({ enacted_epoch: 612 })]]);
    await expect(watch.tick()).resolves.toEqual([REF]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });

  it('still queues the action image when its proposal links cannot be read', async () => {
    const { state, enqueuer, links, watch } = setup();
    await watch.tick();
    links.ids.mockRejectedValueOnce(new Error('snapshot invalid'));
    state.yes = 70;
    await expect(watch.tick()).resolves.toEqual([REF]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'governance-action',
      expect.stringMatching(/^gov_action1/),
      GOVERNANCE_ACTION_OG_THROTTLE_MS,
    );
  });

  it('does not treat a tally the gateway could not read as a change', async () => {
    const { votes, enqueuer, watch } = setup();
    await watch.tick();
    votes.tallies.mockResolvedValueOnce(new Map());
    await watch.tick();
    await watch.tick();
    expect(enqueuer.changed).not.toHaveBeenCalled();
  });

  it('survives a gateway failure and keeps its last view', async () => {
    const { state, gateway, enqueuer, watch } = setup();
    await watch.tick();
    gateway.openActions.mockRejectedValueOnce(new Error('down'));
    await expect(watch.tick()).resolves.toEqual([]);
    state.yes = 80;
    await watch.tick();
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });
});
