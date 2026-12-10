import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { readActionSummaries, sharedReturnCounts } from './action-summaries';

const TX = (n: number) => n.toString(16).padStart(64, '0');
const action = (n: number, overrides: Partial<GatewayAction> = {}) =>
  ({
    id: `gov_action${n}`,
    tx_hash: TX(n),
    cert_index: 0,
    governance_type: 'treasury_withdrawals',
    status: 'voting_open',
    deposit: '100000000000',
    return_address: n === 3 ? 'stake_other' : 'stake_shared',
    submitted_epoch: 90,
    submitted_at: '2026-01-01T12:00:00Z',
    expiration: 96,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: `ipfs://${n}`,
    anchor_hash: `hash${n}`,
    ...overrides,
  }) as GatewayAction;

function gateway(
  actions: GatewayAction[],
  late?: GatewayAction,
  filter: 'supported' | 'unsupported' = 'supported',
) {
  return {
    returnAddressCount: vi.fn((address: string) =>
      Promise.resolve(
        filter === 'supported'
          ? actions.filter((a) => a.return_address === address).length
          : null,
      ),
    ),
    listActions: vi.fn(() =>
      Promise.resolve({
        actions,
        updatedAt: '2026-01-20T00:00:00.000Z',
        epoch: 99,
      }),
    ),
    byIds: vi.fn((refs: string[]) =>
      Promise.resolve(
        new Map(
          [...actions, ...(late ? [late] : [])]
            .flatMap((a) => {
              const ref = `${a.tx_hash}#0`;
              return refs.includes(ref) ? [[ref, a] as const] : [];
            })
            .reverse(),
        ),
      ),
    ),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: {
          body: { title: `Title ${a.id}` },
          authors: [{ name: 'Ada' }, { name: ' ' }],
        },
      }),
    ),
  };
}

describe('readActionSummaries', () => {
  it('summarises known references, finds a newly submitted one, and leaves unknown ones out', async () => {
    const g = gateway(
      [action(1), action(2, { ratified_epoch: 95 })],
      action(5),
    );
    const summaries = await readActionSummaries(
      g as never,
      [`${TX(1)}#0`, `${TX(2).toUpperCase()}#0`, `${TX(5)}#0`, `${TX(9)}#0`],
      95,
    );
    expect([...summaries.keys()]).toEqual([
      `${TX(1)}#0`,
      `${TX(2)}#0`,
      `${TX(5)}#0`,
    ]);
    expect(summaries.get(`${TX(1)}#0`)).toMatchObject({
      ref: `${TX(1)}#0`,
      id: 'gov_action1',
      txHash: TX(1),
      certIndex: 0,
      governanceType: 'treasury_withdrawals',
      type: 'treasury-withdrawal',
      status: 'voting',
      title: 'Title gov_action1',
      authors: ['Ada'],
      anchorState: 'match',
      returnAddress: 'stake_shared',
      submittedAt: '2026-01-01T12:00:00.000Z',
    });
    expect(summaries.get(`${TX(2)}#0`)?.status).toBe('ratified');
    expect(g.byIds).toHaveBeenCalledTimes(1);
    expect(g.listActions).not.toHaveBeenCalled();
  });

  it('skips anchor reads when only lifecycle is needed', async () => {
    const g = gateway([action(1)]);
    const summaries = await readActionSummaries(
      g as never,
      [`${TX(1)}#0`],
      95,
      {
        anchors: false,
      },
    );
    expect(summaries.get(`${TX(1)}#0`)).toMatchObject({
      title: null,
      authors: [],
      anchorState: null,
    });
    expect(g.anchor).not.toHaveBeenCalled();
  });
});

describe('sharedReturnCounts', () => {
  const addresses = ['stake_shared', 'stake_other', 'stake_none'];
  const expected = { stake_shared: 2, stake_other: 1, stake_none: 0 };

  it('asks the gateway for one filtered count per address and never reads the list', async () => {
    const g = gateway([action(1), action(2), action(3)]);
    const counts = await sharedReturnCounts(g as never, [
      ...addresses,
      'stake_shared',
    ]);
    expect(Object.fromEntries(counts)).toEqual(expected);
    expect(g.returnAddressCount.mock.calls.map(([a]) => a)).toEqual(addresses);
    expect(g.listActions).not.toHaveBeenCalled();
  });

  it('counts from the whole action list while the gateway has no return-address filter', async () => {
    const g = gateway(
      [action(1), action(2), action(3)],
      undefined,
      'unsupported',
    );
    const counts = await sharedReturnCounts(g as never, addresses);
    expect(Object.fromEntries(counts)).toEqual(expected);
    expect(g.listActions).toHaveBeenCalledExactlyOnceWith();
  });

  it('reads no action when there is no address to count', async () => {
    const g = gateway([action(1)]);
    await expect(sharedReturnCounts(g as never, [])).resolves.toEqual(
      new Map(),
    );
    expect(g.listActions).not.toHaveBeenCalled();
    expect(g.returnAddressCount).not.toHaveBeenCalled();
  });
});
