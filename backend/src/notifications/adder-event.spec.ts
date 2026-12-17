import { describe, expect, it } from 'vitest';
import { parseAdderGovernance } from './adder-event';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
const drepId = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);

const hash = (character: string, length = 64) => character.repeat(length);
const event = {
  timestamp: '2026-07-17T21:40:00Z',
  type: 'input.governance',
  context: {
    transactionHash: hash('a'),
    blockNumber: 10528430,
    slotNumber: 68493120,
    transactionIdx: 3,
    networkMagic: 764824073,
  },
  payload: {
    blockHash: hash('b'),
    votingProcedures: [
      {
        voterType: 'DRep',
        voterHash: hash('c', 56),
        voterId: drepId,
        govActionTxId: hash('d'),
        govActionIndex: 0,
        vote: 'Yes',
      },
      {
        voterType: 'SPO',
        voterHash: hash('e', 56),
        voterId: 'pool1example',
        govActionTxId: hash('d'),
        govActionIndex: 0,
        vote: 'No',
      },
    ],
  },
};

describe('Adder governance event parsing', () => {
  it('extracts DRep votes and retains the chain point and network', () => {
    expect(parseAdderGovernance(event, 764824073)).toEqual([
      {
        txId: hash('a'),
        blockHash: hash('b'),
        slot: 68493120,
        networkMagic: 764824073,
        drepHash: hash('c', 56),
        drepId: drepId,
        actionId: `${hash('d')}#0`,
        vote: 'Yes',
        at: new Date('2026-07-17T21:40:00Z'),
      },
    ]);
  });

  it('rejects events from a different network and malformed vote data', () => {
    expect(() => parseAdderGovernance(event, 2)).toThrow();
    expect(() =>
      parseAdderGovernance(
        {
          ...event,
          payload: {
            ...event.payload,
            votingProcedures: [
              { ...event.payload.votingProcedures[0], govActionTxId: 'bad' },
            ],
          },
        },
        764824073,
      ),
    ).toThrow();
  });

  it('ignores other event types and governance events without votes', () => {
    expect(parseAdderGovernance({ type: 'input.block' }, 764824073)).toEqual(
      [],
    );
    expect(
      parseAdderGovernance(
        { ...event, payload: { blockHash: hash('b') } },
        764824073,
      ),
    ).toEqual([]);
  });
  it('refuses mismatched full DRep identity and hash', () => {
    expect(() =>
      parseAdderGovernance(
        {
          ...event,
          payload: {
            ...event.payload,
            votingProcedures: [
              {
                ...event.payload.votingProcedures[0],
                voterHash: 'f'.repeat(56),
              },
            ],
          },
        },
        764824073,
      ),
    ).toThrow('disagree');
  });
});
