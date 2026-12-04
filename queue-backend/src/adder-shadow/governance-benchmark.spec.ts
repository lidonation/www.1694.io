import { describe, expect, it } from 'vitest';
import { measureReads, percentile } from './governance-benchmark';
describe('governance benchmark measurement contract', () => {
  it('uses nearest-rank percentiles and rejects invalid or empty samples', () => {
    expect(percentile([4, 1, 3, 2], 0.5)).toBe(2);
    expect(
      percentile(
        Array.from({ length: 100 }, (_, i) => i + 1),
        0.95,
      ),
    ).toBe(95);
    expect(() => percentile([], 0.95)).toThrow();
    expect(() => percentile([1], Number.NaN)).toThrow();
  });
  it('bounds concurrent readers, records every latency and fails closed on a query error', async () => {
    let inFlight = 0,
      peak = 0,
      calls = 0;
    const result = await measureReads(
      async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await Promise.resolve();
        calls++;
        inFlight--;
      },
      3,
      5,
    );
    expect(calls).toBe(15);
    expect(peak).toBeLessThanOrEqual(3);
    expect(result.samplesMs).toHaveLength(15);
    expect(result.errors).toBe(0);
    expect(result.throughputPerSecond).toBeGreaterThan(0);
    await expect(
      measureReads(() => Promise.reject(new Error('mismatch')), 1, 1),
    ).rejects.toThrow('mismatch');
    await expect(
      measureReads(
        async () => {
          await Promise.resolve();
        },
        99,
        1,
      ),
    ).rejects.toThrow();
  });
});
