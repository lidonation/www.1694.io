import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import type { GatewayVote } from '../governance/gateway-votes';
import {
  chainOrder,
  periodVote,
  type DelegationPeriod,
} from './delegator-record.service';

const drep = (byte: string, cip129 = false) =>
  bech32.encode(
    'drep',
    bech32.toWords(
      Buffer.from(`${cip129 ? '22' : ''}${byte.repeat(28)}`, 'hex'),
    ),
  );
const tx = (n: number) => n.toString(16).padStart(64, '0');
const OLD = drep('11');
const NEW = drep('22');

const vote = (
  slot: number,
  hash: number,
  voter: string,
  choice: GatewayVote['vote'],
  anchor: string | null = null,
): GatewayVote => ({
  tx_hash: tx(hash),
  cert_index: 0,
  proposal_id: 'gov_action1x',
  proposal_tx_hash: 'aa'.repeat(32),
  proposal_cert_index: 0,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote: choice,
  counted: true,
  epoch: 5,
  slot,
  voted_at: '2026-12-01T00:00:00Z',
  anchor_url: anchor,
  anchor_hash: null,
  voting_power: null,
  power_epoch: null,
});

// The redelegation (tx 30) and a vote (tx 31) share slot 30; tx 30 comes first.
const periods: DelegationPeriod[] = [
  {
    id: 'second',
    drep: NEW,
    start: { slot: '30', tx_hash: tx(30) },
    end: null,
    fromEpoch: 5,
    toEpoch: null,
  },
  {
    id: 'first',
    drep: OLD,
    start: { slot: '10', tx_hash: tx(10) },
    end: { slot: '30', tx_hash: tx(30) },
    fromEpoch: 5,
    toEpoch: 5,
  },
];
const positions: Record<string, number> = { [tx(30)]: 1, [tx(31)]: 2 };

function gateway() {
  return {
    getTransaction: vi.fn(async (hash: string) => ({
      hash,
      index: positions[hash],
    })),
  };
}

describe('periodVote', () => {
  it('uses the newest vote inside a delegation period, including an intra-epoch redelegation', async () => {
    const chain = gateway();
    const order = chainOrder(chain);
    const votes = [
      vote(20, 20, OLD, 'abstain', 'ipfs://fixture'),
      vote(20, 21, NEW, 'yes'),
      vote(30, 31, OLD, 'no'),
    ];
    await expect(periodVote(order, periods, votes, '40')).resolves.toEqual({
      period: 'first',
      vote: 'abstain',
      rationale: 'ipfs://fixture',
    });
    expect(chain.getTransaction).toHaveBeenCalledTimes(2);
  });

  it('matches a vote cast under the CIP-129 spelling of the period DRep', async () => {
    const votes = [vote(30, 31, drep('22', true), 'yes')];
    await expect(
      periodVote(chainOrder(gateway()), periods, votes, '40'),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
  });

  it('ignores votes after the verified tip and returns null when no period voted', async () => {
    const votes = [vote(41, 41, NEW, 'yes'), vote(5, 5, OLD, 'no')];
    await expect(
      periodVote(chainOrder(gateway()), periods, votes, '40'),
    ).resolves.toBeNull();
  });
});

describe('chainOrder', () => {
  it('orders by slot without asking the gateway, and reads a position once', async () => {
    const chain = gateway();
    const order = chainOrder(chain);
    expect(
      await order({ slot: '9', tx_hash: tx(30) }, { slot: '10', tx_index: 0 }),
    ).toBeLessThan(0);
    expect(chain.getTransaction).not.toHaveBeenCalled();
    expect(
      await order({ slot: '30', tx_index: 1 }, { slot: '30', tx_hash: tx(30) }),
    ).toBe(0);
    expect(
      await order(
        { slot: '30', tx_hash: tx(31) },
        { slot: '30', tx_hash: tx(30) },
      ),
    ).toBeGreaterThan(0);
    expect(chain.getTransaction).toHaveBeenCalledTimes(2);
  });
});
