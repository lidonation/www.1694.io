import { describe, expect, it } from 'vitest';
import { inBatches } from './in-batches';

describe('inBatches', () => {
  it('never runs more than the batch size at once and covers every item', async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await inBatches([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      seen.push(n);
      running--;
    });
    expect(peak).toBe(3);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('does nothing for no items', async () => {
    await expect(
      inBatches([], 6, () => Promise.reject(new Error())),
    ).resolves.toBeUndefined();
  });
});
