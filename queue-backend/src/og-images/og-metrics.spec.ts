import { describe, expect, it, vi } from 'vitest';
import { OG_WORKER_OPTIONS } from './og-images.worker';
import { ogQueueMetrics, type OgMetricsQueue } from './og-metrics';

const NOW = 1_800_000_000_000;

type TimedJob = {
  timestamp: number;
  delay?: number;
  opts?: { delay?: number };
};

const queue = ({
  counts = { wait: 0, active: 0, delayed: 0, failed: 0 },
  failedTotal = 0,
  oldestWaiting,
  nextDelayed,
}: {
  counts?: Record<string, number>;
  failedTotal?: number;
  oldestWaiting?: TimedJob;
  nextDelayed?: TimedJob;
} = {}): OgMetricsQueue => ({
  getJobCounts: vi.fn(async () => counts),
  getMetrics: vi.fn(async () => ({
    meta: { count: failedTotal, prevTS: 0, prevCount: 0 },
    data: [],
    count: 0,
  })),
  getJobs: vi.fn(async (types?: string | string[]) => {
    const job = types?.[0] === 'wait' ? oldestWaiting : nextDelayed;
    return job ? [job as never] : [];
  }),
});

const sample = (text: string, name: string) =>
  text
    .split('\n')
    .find((line) => line.startsWith(`${name} `))
    ?.split(' ')[1];

describe('ogQueueMetrics', () => {
  it('exposes job counts by state and the all-time failed total', async () => {
    const text = await ogQueueMetrics(
      queue({
        counts: { wait: 3, active: 2, delayed: 40, failed: 1 },
        failedTotal: 17,
      }),
      NOW,
    );
    expect(text).toContain('og_images_jobs{state="waiting"} 3');
    expect(text).toContain('og_images_jobs{state="active"} 2');
    expect(text).toContain('og_images_jobs{state="delayed"} 40');
    expect(text).toContain('og_images_jobs{state="failed"} 1');
    expect(sample(text, 'og_images_failed_total')).toBe('17');
    expect(text).toContain('# TYPE og_images_failed_total counter');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('reports no lag when nothing is due', async () => {
    const text = await ogQueueMetrics(
      queue({ nextDelayed: { timestamp: NOW - 1_000, delay: 60_000 } }),
      NOW,
    );
    expect(sample(text, 'og_images_lag_seconds')).toBe('0');
  });

  it('measures lag from when the oldest waiting render fell due', async () => {
    const text = await ogQueueMetrics(
      queue({ oldestWaiting: { timestamp: NOW - 120_000, delay: 60_000 } }),
      NOW,
    );
    expect(sample(text, 'og_images_lag_seconds')).toBe('60');
  });

  it('measures a promoted render from its original due time, not its enqueue time', async () => {
    // BullMQ zeroes `delay` when it promotes a delayed job; `opts.delay` keeps the hold.
    const text = await ogQueueMetrics(
      queue({
        oldestWaiting: {
          timestamp: NOW - 905_000,
          delay: 0,
          opts: { delay: 900_000 },
        },
      }),
      NOW,
    );
    expect(sample(text, 'og_images_lag_seconds')).toBe('5');
  });

  it('counts an overdue delayed render as lag, as when no worker promotes it', async () => {
    const text = await ogQueueMetrics(
      queue({
        oldestWaiting: { timestamp: NOW - 5_000 },
        nextDelayed: { timestamp: NOW - 1_000_000, delay: 100_000 },
      }),
      NOW,
    );
    expect(sample(text, 'og_images_lag_seconds')).toBe('900');
  });
});

describe('OG worker options', () => {
  it('turn on the BullMQ metrics the failed total reads', () => {
    expect(OG_WORKER_OPTIONS.metrics.maxDataPoints).toBeGreaterThan(0);
  });
});
