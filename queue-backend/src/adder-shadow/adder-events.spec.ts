import { describe, expect, it } from 'vitest';
import { AdderEventError, parseExactJson, toChainEvent } from './adder-events';
import { blockEvents, hash } from './adder-shadow.fixtures';

// Recorded from Adder v0.47.0 on Preview (transaction payload trimmed to the fields read).
const PREVIEW = {
  rollback:
    '{"type": "input.rollback", "payload": {"blockHash": "2b7fe12d807e4e363ff7c4b02f20df30f4660972729a1d6875bf725ff69d0e4a", "slotNumber": 129703452}, "timestamp": "2026-12-04T05:24:34.952610331Z"}',
  block:
    '{"type": "input.block", "context": {"era": "Conway", "slotNumber": 129703575, "blockNumber": 4925503, "networkMagic": 2}, "payload": {"blockHash": "5c1e789d4f29c070ca7bd5c6c3ef3b87aa95619ddcc664ff8a17faa7b435449d", "issuerVkey": "77f97d98a1cebccba0c229aba4a49b8d89b02900642fb2604786dc1c", "blockBodySize": 400, "transactionCount": 1}, "timestamp": "2026-12-04T05:24:35.396857794Z"}',
  transaction:
    '{"type": "input.transaction", "context": {"slotNumber": 129703575, "blockNumber": 4925503, "networkMagic": 2, "transactionIdx": 0, "transactionHash": "05ec0f95a081bf272a3e667a05a252f8e707591d42a2d93e322ce0d583a22be5"}, "payload": {"fee": 172893, "blockHash": "5c1e789d4f29c070ca7bd5c6c3ef3b87aa95619ddcc664ff8a17faa7b435449d"}, "timestamp": "2026-12-04T05:24:35.396862903Z"}',
};
const event = (json: string, magic = 2) =>
  toChainEvent(parseExactJson(json), magic);

describe('Adder event mapping', () => {
  it('maps recorded Preview rollback, block and transaction rows to chain positions', () => {
    expect(event(PREVIEW.rollback)).toEqual({
      kind: 'rollback',
      point: {
        slot: 129703452,
        hash: '2b7fe12d807e4e363ff7c4b02f20df30f4660972729a1d6875bf725ff69d0e4a',
      },
    });
    const block = {
      slot: 129703575,
      number: 4925503,
      hash: '5c1e789d4f29c070ca7bd5c6c3ef3b87aa95619ddcc664ff8a17faa7b435449d',
    };
    expect(event(PREVIEW.block)).toEqual({
      kind: 'block',
      block,
      transactionCount: 1,
    });
    expect(event(PREVIEW.transaction)).toEqual({
      kind: 'transaction',
      block,
      txIndex: 0,
      txHash:
        '05ec0f95a081bf272a3e667a05a252f8e707591d42a2d93e322ce0d583a22be5',
    });
  });

  it('keeps lovelace beyond 2^53 exact and maps votes and delegations', () => {
    const [, , governance] = blockEvents({
      ref: { slot: 10, number: 1, hash: hash('b1') },
      txs: [
        {
          hash: hash('t1'),
          proposalDeposit: '45000000000000001',
          votes: [{ voter: 'alice', action: 'a1', vote: 'Yes' }],
          delegations: [{ credential: 'c1', drep: 'alice' }],
        },
      ],
    });
    expect(governance).toContain('"deposit":45000000000000001');
    const mapped = event(governance);
    expect(mapped).toMatchObject({
      kind: 'governance',
      tx: {
        txIndex: 0,
        proposals: [{ deposit: '45000000000000001', index: 0 }],
        votes: [{ vote: 'Yes', govActionIndex: 0, voterType: 'DRep' }],
        voteDelegations: [{ drepType: 'KeyHash', deposit: '0' }],
        drepCertificates: [],
        committeeCertificates: [],
      },
    });
  });

  it('accepts the origin rollback Adder writes when it starts from genesis', () => {
    expect(
      event(
        '{"type":"input.rollback","payload":{"blockHash":"","slotNumber":0}}',
      ),
    ).toEqual({ kind: 'rollback', point: { slot: 0, hash: '' } });
  });

  it.each([
    ['another network', PREVIEW.block, 764824073],
    ['a truncated block hash', PREVIEW.block.replace('5c1e789d4f', '5c1e'), 2],
    [
      'a non-origin rollback without a hash',
      '{"type":"input.rollback","payload":{"blockHash":"","slotNumber":5}}',
      2,
    ],
    ['an untyped document', '{"payload":{}}', 2],
  ])('rejects %s', (_name, json, magic) => {
    expect(() => event(json, magic)).toThrow(AdderEventError);
  });

  it('names the expected hex shape in validation errors', () => {
    expect(() =>
      event(
        '{"type":"input.rollback","payload":{"blockHash":"XYZ","slotNumber":5}}',
      ),
    ).toThrow('blockHash is not hex');
    expect(() => event(PREVIEW.block.replace('5c1e789d4f', '5c1e'))).toThrow(
      'blockHash is not 32-byte hex',
    );
  });

  it('ignores event types the shadow does not project', () => {
    expect(event('{"type":"input.drep-registration","payload":{}}')).toBeNull();
  });
});
