import { describe, expect, it } from 'vitest';
import { parseExactJson, toChainEvent } from './adder-events';
import { BlockAssembler, StreamIntegrityError } from './block-assembler';
import {
  type SimBlock,
  blockEvents,
  hash,
  rollbackEvent,
} from './adder-shadow.fixtures';

const block = (n: number, txs = 2, label = 'main'): SimBlock => ({
  ref: { number: n, slot: n * 20, hash: hash(`${label}${n}`) },
  txs: Array.from({ length: txs }, (_, i) => ({
    hash: hash(`${label}${n}t${i}`),
    votes: i === 0 ? [{ voter: 'v', action: 'a', vote: 'Yes' }] : undefined,
  })),
});

function feed(assembler: BlockAssembler, docs: string[], start = 1) {
  return docs.flatMap((json, i) =>
    assembler.push({
      position: String(start + i),
      event: toChainEvent(parseExactJson(json)),
    }),
  );
}

describe('block assembly', () => {
  it('releases a block only when the next block arrives, at its last row', () => {
    const assembler = new BlockAssembler();
    const first = blockEvents(block(1));
    expect(feed(assembler, first)).toEqual([]);
    const steps = feed(assembler, blockEvents(block(2)), first.length + 1);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      kind: 'forward',
      block: { number: 1 },
      position: String(first.length),
    });
    expect(steps[0].kind === 'forward' && steps[0].governance).toHaveLength(1);
    expect(assembler.pendingBlock?.number).toBe(2);
  });

  it('drops a pending block that a rollback removes and keeps one it does not', () => {
    const assembler = new BlockAssembler();
    feed(assembler, blockEvents(block(1)));
    expect(feed(assembler, [rollbackEvent({ slot: 0, hash: '' })], 9)).toEqual([
      { kind: 'backward', point: { slot: 0, hash: '' }, position: '9' },
    ]);
    feed(assembler, blockEvents(block(1)), 10);
    const steps = feed(
      assembler,
      [rollbackEvent({ slot: 20, hash: hash('main1') })],
      20,
    );
    expect(steps.map((s) => s.kind)).toEqual(['forward', 'backward']);
  });

  it.each([
    [
      'a lost transaction row',
      (docs: string[]) => docs.filter((_, i) => i !== 3),
    ],
    ['a lost block row', (docs: string[]) => docs.slice(1)],
    ['a repeated row inside a block', (docs: string[]) => [...docs, docs[1]]],
  ])('detects %s instead of committing the block', (_name, damage) => {
    const assembler = new BlockAssembler();
    expect(() =>
      feed(assembler, [
        ...damage(blockEvents(block(1))),
        ...blockEvents(block(2)),
      ]),
    ).toThrow(StreamIntegrityError);
  });

  it('cannot see a lone lost governance row: Adder transaction rows omit votes', () => {
    const lost = (docs: string[]) => docs.filter((_, i) => i !== 2);
    for (const assembler of [new BlockAssembler(), new BlockAssembler(false)]) {
      const steps = feed(assembler, [
        ...lost(blockEvents(block(1))),
        ...blockEvents(block(2)),
      ]);
      expect(steps[0]).toMatchObject({ block: { number: 1 }, governance: [] });
    }
  });
});
