import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import { parseAdderGovernance } from './adder-event';
import {
  DRep,
  Ed25519KeyHash,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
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

  // Mainnet vote 77ab0eb7…, 2026-12-18: Adder 0.47 sent this script DRep as
  // drep1xdpfky… (header 0x33), was refused, and crash-looped replaying it.
  const scriptHash = '429b12461640cefd3a4a192f7c531d8f6c6d33610b727f481eb22d39';
  const scriptDrep =
    'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx';
  const withHeader = (header: number, hex = scriptHash) =>
    bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(header.toString(16) + hex, 'hex')),
      128,
    );
  const scriptVote = (voterId: string, voterHash = scriptHash) => ({
    ...event,
    payload: {
      ...event.payload,
      votingProcedures: [
        { ...event.payload.votingProcedures[0], voterHash, voterId },
      ],
    },
  });

  it('reads script DRep votes in CIP-129 and in the form Adder 0.47 sends', () => {
    expect(
      DRep.new_script_hash(ScriptHash.from_hex(scriptHash)).to_bech32(true),
    ).toBe(scriptDrep);
    for (const voterId of [scriptDrep, withHeader(0x33)]) {
      expect(parseAdderGovernance(scriptVote(voterId), 764824073)).toEqual([
        expect.objectContaining({ drepHash: scriptHash, drepId: scriptDrep }),
      ]);
    }
  });

  it('still refuses unknown headers and Adder script IDs for another hash', () => {
    expect(() =>
      parseAdderGovernance(scriptVote(withHeader(0x44)), 764824073),
    ).toThrow();
    expect(() =>
      parseAdderGovernance(
        scriptVote(withHeader(0x33), 'f'.repeat(56)),
        764824073,
      ),
    ).toThrow('disagree');
  });
});
