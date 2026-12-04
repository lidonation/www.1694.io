import { performance } from 'node:perf_hooks';

export function percentile(samples: number[], quantile: number): number {
  if (
    !samples.length ||
    !Number.isFinite(quantile) ||
    quantile <= 0 ||
    quantile > 1 ||
    samples.some((v) => !Number.isFinite(v) || v < 0)
  )
    throw new Error('invalid percentile samples');
  return [...samples].sort((a, b) => a - b)[
    Math.ceil(samples.length * quantile) - 1
  ];
}

/** End-to-end client latencies, not server execution time. Errors invalidate a run. */
export async function measureReads(
  read: () => Promise<unknown>,
  concurrency: number,
  iterations: number,
) {
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 8 ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 10000
  )
    throw new Error('invalid measurement bounds');
  const samplesMs: number[] = [];
  let failure: { error: unknown } | null = null;
  const start = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let i = 0; i < iterations; i++) {
        if (failure) return;
        const at = performance.now();
        try {
          await read();
          samplesMs.push(performance.now() - at);
        } catch (error: unknown) {
          failure = { error };
          return;
        }
      }
    }),
  );
  if (failure) throw failure.error;
  const elapsedMs = performance.now() - start;
  return {
    samplesMs,
    elapsedMs,
    concurrency,
    iterationsPerReader: iterations,
    errors: 0,
    p50: percentile(samplesMs, 0.5),
    p95: percentile(samplesMs, 0.95),
    p99: percentile(samplesMs, 0.99),
    throughputPerSecond: (samplesMs.length * 1000) / elapsedMs,
  };
}
