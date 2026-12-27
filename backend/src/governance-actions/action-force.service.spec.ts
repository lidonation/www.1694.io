import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { ConstitutionLedgerService } from 'src/constitution/constitution-ledger.service';
import { ConstitutionService } from 'src/constitution/constitution.service';
import type { LedgerConstitution } from 'src/constitution/constitution.types';
import { canonicalActionId } from 'src/governance/action-id';
import { coldCip129 } from 'src/governance/committee-roster';
import type {
  ChainCache,
  GatewayAction,
  GatewayActions,
} from 'src/governance/gateway-actions';
import { chainAction } from '../../test/gateway-actions.fake';
import {
  ActionForceService,
  changedParameters,
  FORCE_DEADLINE_MS,
  TITLE_DEADLINE_MS,
} from './action-force.service';

const tx = (n: number) => String(n).padStart(64, '0');
const ref = (n: number) => `${tx(n)}#0`;
const id = (n: number) => canonicalActionId(ref(n));
/** Action `n` is titled "Action n" unless a test says otherwise. */
const enacted = (n: number, epoch: number, governance_type: string) =>
  chainAction(ref(n), { governance_type, enacted_epoch: epoch });
const number = (action: { tx_hash: string }) => Number(action.tx_hash);

const hash = (n: number) => String(n).padStart(56, '0');
const update = (removed: number[], added: Record<number, number>) => ({
  tag: 'UpdateCommittee',
  contents: [
    null,
    removed.map((n) => ({ scriptHash: hash(n) })),
    Object.fromEntries(
      Object.entries(added).map(([n, term]) => [
        `scriptHash-${hash(Number(n))}`,
        term,
      ]),
    ),
    { numerator: 2, denominator: 3 },
  ],
});
const constitution = (n: number) => ({
  tag: 'NewConstitution',
  contents: [
    null,
    { anchor: { url: `ipfs://${n}`, dataHash: tx(n) }, script: null },
  ],
});

function setup({
  actions,
  parameters = {},
  bodies = {},
  serving = [],
  ledger = null,
}: {
  actions: GatewayAction[];
  parameters?: Record<number, Record<string, unknown>>;
  bodies?: Record<number, unknown>;
  serving?: Array<[member: number, status: string]>;
  ledger?: LedgerConstitution | null;
}) {
  const gateway = {
    listActions: () =>
      Promise.resolve({ actions, epoch: 660, updatedAt: '2026-12-24' }),
    description: vi.fn((action: GatewayAction) =>
      number(action) in bodies
        ? Promise.resolve(bodies[number(action)])
        : Promise.reject(new Error('timed out')),
    ),
    anchor: (action: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Action ${number(action)}` } },
      }),
  } as unknown as GatewayActions;
  const getProposalParameters = vi.fn((tx: string) =>
    Number(tx) in parameters
      ? Promise.resolve({ parameters: parameters[Number(tx)] })
      : Promise.reject(new Error('timed out')),
  );
  const chain = {
    getProposalParameters,
    readGatewayGovernance: (_: string, { epoch }: { epoch: number }) =>
      Promise.resolve({
        epoch,
        freshness: 'current',
        data: {
          epoch,
          members: serving.map(([member, status]) => ({
            cold_id: coldCip129(hash(member), true),
            status,
          })),
        },
      }),
  } as unknown as BlockfrostService;
  const store = new Map<string, unknown>();
  const cache = {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown) =>
      Promise.resolve(void store.set(key, value)),
  } as ChainCache;
  const constitutions = new ConstitutionService(
    gateway,
    new ConfigService({
      CARDANO_API_URL: 'https://cardano-mainnet.blockfrost.io/api/v0',
    }),
    {
      read: () => Promise.resolve(ledger),
    } as unknown as ConstitutionLedgerService,
    {} as never,
    {} as never,
  );
  const forces = new ActionForceService(gateway, chain, cache, constitutions);
  return {
    read: (n: number) => forces.read(ref(n)),
    gateway,
    constitutions,
    getProposalParameters,
  };
}
const link = (n: number) => ({ id: id(n), title: `Action ${n}` });

describe('ActionForceService', () => {
  afterEach(() => vi.useRealTimers());

  it('replaces a hard fork completely, and links both ways', async () => {
    const { read } = setup({
      actions: [
        enacted(1, 537, 'hard_fork_initiation'),
        chainAction(ref(3), { governance_type: 'hard_fork_initiation' }),
        enacted(2, 644, 'hard_fork_initiation'),
      ],
    });
    expect(await read(1)).toEqual({
      state: 'not_in_force',
      replacedBy: [link(2)],
      replaces: [],
    });
    expect(await read(2)).toEqual({
      state: 'in_force',
      replacedBy: [],
      replaces: [{ ...link(1), effect: 'repeals' }],
    });
    expect(await read(3)).toBeNull();
  });

  it('gives no answer for a treasury withdrawal or an action it does not know', async () => {
    const { read } = setup({
      actions: [enacted(1, 580, 'treasury_withdrawals')],
    });
    expect(await read(1)).toBeNull();
    expect(await read(2)).toBeNull();
  });

  it('follows each parameter, and each cost model by Plutus version', async () => {
    const { read, getProposalParameters } = setup({
      // Mainnet on 24 December 2026, plus one change (5) that touches only a part.
      actions: [
        enacted(1, 526, 'parameter_change'),
        enacted(2, 614, 'parameter_change'),
        enacted(3, 638, 'parameter_change'),
        enacted(4, 643, 'parameter_change'),
        enacted(5, 650, 'parameter_change'),
      ],
      parameters: {
        1: { epoch: null, min_fee_a: null, cost_models: { PlutusV3: [1] } },
        2: { max_tx_ex_mem: '16500000', max_block_ex_mem: '72000000' },
        3: { cost_models: { PlutusV1: [1], PlutusV2: [1], PlutusV3: [2] } },
        4: { committee_min_size: '5' },
        5: { max_tx_ex_mem: '1', cost_models: { PlutusV1: [3] } },
      },
    });
    expect(await read(1)).toEqual({
      state: 'not_in_force',
      replacedBy: [link(3)],
      replaces: [],
    });
    expect(await read(2)).toEqual({
      state: 'partially_in_force',
      replacedBy: [link(5)],
      replaces: [],
    });
    expect(await read(3)).toEqual({
      state: 'partially_in_force',
      replacedBy: [link(5)],
      replaces: [{ ...link(1), effect: 'repeals' }],
    });
    expect(await read(4)).toEqual({
      state: 'in_force',
      replacedBy: [],
      replaces: [],
    });
    expect((await read(5))?.replaces).toEqual([
      { ...link(2), effect: 'amends' },
      { ...link(3), effect: 'amends' },
    ]);
    expect(getProposalParameters).toHaveBeenCalledTimes(5);
  });

  it('says the change that took the last parameter repeals, and those before it amend', async () => {
    const { read } = setup({
      actions: [
        enacted(1, 600, 'parameter_change'),
        enacted(2, 610, 'parameter_change'),
        enacted(3, 620, 'parameter_change'),
        enacted(4, 630, 'parameter_change'),
      ],
      parameters: {
        1: { min_fee_a: 1, min_fee_b: 1 },
        2: { min_fee_a: 2 },
        3: { min_fee_b: 3 },
        4: { min_fee_a: 4 },
      },
    });
    expect(await read(1)).toMatchObject({
      state: 'not_in_force',
      replacedBy: [link(2), link(3)],
    });
    expect((await read(2))?.replaces).toEqual([
      { ...link(1), effect: 'amends' },
    ]);
    expect((await read(3))?.replaces).toEqual([
      { ...link(1), effect: 'repeals' },
    ]);
    // Nothing of action 1 was left for action 4 to change.
    expect((await read(4))?.replaces).toEqual([
      { ...link(2), effect: 'repeals' },
    ]);
  });

  it('gives no answer when parameters are unreadable, never "in force"', async () => {
    const { read } = setup({
      actions: [
        enacted(1, 526, 'parameter_change'),
        enacted(2, 614, 'parameter_change'),
        enacted(3, 638, 'parameter_change'),
      ],
      parameters: { 1: { min_fee_a: 1 }, 3: { min_fee_a: 2 } },
    });
    expect(await read(1)).toBeNull();
    expect(await read(2)).toBeNull();
    // Nothing follows the newest one, but action 2 may have come between.
    expect(await read(3)).toMatchObject({ state: 'in_force', replaces: [] });
    for (const parameters of [{ cost_models: [1] }, { min_fee_a: null }])
      expect(
        await setup({
          actions: [enacted(1, 526, 'parameter_change')],
          parameters: { 1: parameters },
        }).read(1),
      ).toBeNull();
  });

  it('asks again after an answer without parameters, instead of keeping it', async () => {
    const { read, getProposalParameters } = setup({
      actions: [enacted(1, 526, 'parameter_change')],
      parameters: { 1: { min_fee_a: 1 } },
    });
    getProposalParameters.mockResolvedValueOnce({
      parameters: { min_fee_a: null },
    });
    expect(await read(1)).toBeNull();
    expect(await read(1)).toMatchObject({ state: 'in_force' });
  });

  it('gives no answer for two enactments of one chain in the same epoch', async () => {
    const { read } = setup({
      actions: [
        enacted(1, 600, 'parameter_change'),
        enacted(2, 620, 'parameter_change'),
        enacted(3, 620, 'parameter_change'),
        enacted(4, 620, 'hard_fork_initiation'),
      ],
      parameters: { 1: { a0: 1 }, 2: { a0: 2 }, 3: { rho: 3 } },
    });
    expect(await read(2)).toBeNull();
    expect(await read(3)).toBeNull();
    expect(await read(1)).toMatchObject({
      state: 'not_in_force',
      replacedBy: [link(2)],
    });
    // Another chain has its own order.
    expect(await read(4)).toMatchObject({ state: 'in_force' });
  });

  describe('committee', () => {
    const actions = [
      enacted(1, 581, 'new_committee'),
      enacted(2, 602, 'new_committee'),
      enacted(3, 654, 'new_committee'),
    ];
    // The shape of Mainnet: 3 removes 12, and gives 11 and 21 a new term.
    const bodies = {
      1: update([], { 11: 653, 12: 653, 13: 726 }),
      2: update([], { 21: 653 }),
      3: update([12], { 11: 799, 21: 799 }),
    };

    it('keeps an update partly in force while a member it added still serves', async () => {
      const { read } = setup({
        actions,
        bodies,
        serving: [
          [11, 'authorized'],
          [13, 'not_authorized'],
          [21, 'authorized'],
        ],
      });
      expect(await read(1)).toEqual({
        state: 'partially_in_force',
        replacedBy: [link(2), link(3)],
        replaces: [],
      });
      expect(await read(2)).toEqual({
        state: 'not_in_force',
        replacedBy: [link(3)],
        replaces: [{ ...link(1), effect: 'amends' }],
      });
      expect(await read(3)).toEqual({
        state: 'in_force',
        replacedBy: [],
        replaces: [
          { ...link(1), effect: 'amends' },
          { ...link(2), effect: 'repeals' },
        ],
      });
    });

    it.each(['resigned', 'expired'])(
      'ends it when its last member has %s',
      async (status) => {
        const { read } = setup({
          actions,
          bodies,
          serving: [
            [11, 'authorized'],
            [13, status],
          ],
        });
        expect(await read(1)).toMatchObject({ state: 'not_in_force' });
      },
    );

    it('ends every earlier update with a motion of no confidence, until a new committee', async () => {
      const motion = enacted(4, 655, 'no_confidence');
      const { read } = setup({ actions: [...actions, motion], bodies });
      for (const n of [1, 2, 3])
        expect(await read(n)).toMatchObject({ state: 'not_in_force' });
      expect(await read(4)).toEqual({
        state: 'in_force',
        replacedBy: [],
        replaces: [
          { ...link(1), effect: 'repeals' },
          { ...link(3), effect: 'repeals' },
        ],
      });
      const after = setup({
        actions: [...actions, motion, enacted(5, 658, 'new_committee')],
        bodies: { ...bodies, 5: update([], { 11: 900 }) },
      });
      expect(await after.read(4)).toMatchObject({
        state: 'not_in_force',
        replacedBy: [link(5)],
      });
      expect(await after.read(5)).toMatchObject({
        state: 'in_force',
        replaces: [{ ...link(4), effect: 'repeals' }],
      });
    });

    it('gives no answer for a body it cannot read', async () => {
      const { read } = setup({
        actions,
        bodies: { ...bodies, 3: { tag: 'UpdateCommittee', contents: [] } },
      });
      for (const n of [1, 2, 3]) expect(await read(n)).toBeNull();
    });
  });

  describe('constitution', () => {
    const actions = [
      enacted(1, 542, 'new_constitution'),
      enacted(2, 609, 'new_constitution'),
    ];
    const bodies = { 1: constitution(1), 2: constitution(2) };
    const ledger = {
      anchor: { url: 'ipfs://2', hash: tx(2) },
      guardrailsScriptHash: null,
    };

    it('agrees with the Constitution page on the version in force', async () => {
      const { read, constitutions } = setup({ actions, bodies, ledger });
      const { versions, inForceVersionId } = await constitutions.read();
      expect(versions.find((v) => v.id === inForceVersionId)?.actionId).toBe(
        id(2),
      );
      expect(await read(2)).toEqual({
        state: 'in_force',
        replacedBy: [],
        replaces: [{ ...link(1), effect: 'repeals' }],
      });
      expect(await read(1)).toEqual({
        state: 'not_in_force',
        replacedBy: [link(2)],
        replaces: [],
      });
    });

    it('does not say the newest is in force until the ledger confirms it', async () => {
      for (const unsure of [
        null,
        { ...ledger, anchor: { url: 'ipfs://3', hash: tx(3) } },
      ])
        expect(
          await setup({ actions, bodies, ledger: unsure }).read(2),
        ).toBeNull();
    });
  });

  it('still answers when the title of a linked action is slow', async () => {
    vi.useFakeTimers();
    const { read, gateway } = setup({
      actions: [
        enacted(1, 537, 'hard_fork_initiation'),
        enacted(2, 644, 'hard_fork_initiation'),
      ],
    });
    vi.spyOn(gateway, 'anchor').mockReturnValue(new Promise(() => {}));
    const answer = read(1);
    await vi.advanceTimersByTimeAsync(TITLE_DEADLINE_MS);
    expect(await answer).toEqual({
      state: 'not_in_force',
      replacedBy: [{ id: id(2), title: null }],
      replaces: [],
    });
  });

  it('gives up on a slow gateway instead of holding the action page', async () => {
    vi.useFakeTimers();
    const { read, getProposalParameters } = setup({
      actions: [enacted(1, 526, 'parameter_change')],
    });
    getProposalParameters.mockReturnValue(new Promise(() => {}));
    const answer = read(1);
    await vi.advanceTimersByTimeAsync(FORCE_DEADLINE_MS);
    expect(await answer).toBeNull();
  });
});

it('names only the parameters a change sets', () => {
  expect(
    changedParameters({
      tx_hash: 'x',
      parameters: {
        epoch: 526,
        a0: 0,
        rho: null,
        cost_models: { PlutusV1: null, PlutusV3: [1] },
      },
    }),
  ).toEqual(['a0', 'cost_models.PlutusV3']);
  expect(() => changedParameters({ error: 'no such action' })).toThrow();
});
