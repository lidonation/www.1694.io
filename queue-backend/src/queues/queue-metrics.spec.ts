import { describe, expect, it, vi } from 'vitest';
import {
  mcpMetrics,
  QueueMetricsController,
  queueMetrics,
  type MetricsQueue,
} from './queue-metrics';

const NOW = 1_800_000_000_000;

type TimedJob = {
  timestamp: number;
  processedOn?: number;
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
} = {}): MetricsQueue => ({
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

const noRuns = { read: async () => [] };
const ogMetrics = (og: MetricsQueue, now: number) =>
  queueMetrics(new Map([['og-images', og]]), noRuns, now);

const sample = (text: string, name: string) =>
  text
    .split('\n')
    .find((line) => line.startsWith(`${name} `))
    ?.split(' ')[1];

describe('queueMetrics', () => {
  it('exposes job counts by state and the all-time failed total', async () => {
    const text = await ogMetrics(
      queue({
        counts: { wait: 3, active: 2, delayed: 40, failed: 1 },
        failedTotal: 17,
      }),
      NOW,
    );
    expect(text).toContain('queue_jobs{queue="og-images",state="waiting"} 3');
    expect(text).toContain('queue_jobs{queue="og-images",state="active"} 2');
    expect(text).toContain('queue_jobs{queue="og-images",state="delayed"} 40');
    expect(text).toContain('queue_jobs{queue="og-images",state="failed"} 1');
    expect(sample(text, 'queue_failed_total{queue="og-images"}')).toBe('17');
    expect(text).toContain('# TYPE queue_failed_total counter');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('reports no lag when nothing is due', async () => {
    const text = await ogMetrics(
      queue({ nextDelayed: { timestamp: NOW - 1_000, delay: 60_000 } }),
      NOW,
    );
    expect(sample(text, 'queue_lag_seconds{queue="og-images"}')).toBe('0');
  });

  it('measures lag from when the oldest waiting render fell due', async () => {
    const text = await ogMetrics(
      queue({ oldestWaiting: { timestamp: NOW - 120_000, delay: 60_000 } }),
      NOW,
    );
    expect(sample(text, 'queue_lag_seconds{queue="og-images"}')).toBe('60');
  });

  it('measures a promoted render from its original due time, not its enqueue time', async () => {
    // BullMQ zeroes `delay` when it promotes a delayed job; `opts.delay` keeps the hold.
    const text = await ogMetrics(
      queue({
        oldestWaiting: {
          timestamp: NOW - 905_000,
          delay: 0,
          opts: { delay: 900_000 },
        },
      }),
      NOW,
    );
    expect(sample(text, 'queue_lag_seconds{queue="og-images"}')).toBe('5');
  });

  it('counts an overdue delayed render as lag, as when no worker promotes it', async () => {
    const text = await ogMetrics(
      queue({
        oldestWaiting: { timestamp: NOW - 5_000 },
        nextDelayed: { timestamp: NOW - 1_000_000, delay: 100_000 },
      }),
      NOW,
    );
    expect(sample(text, 'queue_lag_seconds{queue="og-images"}')).toBe('900');
  });

  it('does not count a job put back until later as lag', async () => {
    const text = await ogMetrics(
      queue({
        nextDelayed: {
          timestamp: NOW - 7_200_000,
          processedOn: NOW - 60_000,
          delay: 3_600_000,
          opts: { delay: 1000 },
        },
      }),
      NOW,
    );
    expect(sample(text, 'queue_lag_seconds{queue="og-images"}')).toBe('0');
  });

  it('labels the figures of each queue', async () => {
    const text = await queueMetrics(
      new Map([
        ['sitemap', queue({ failedTotal: 2 })],
        [
          'budget-snapshots',
          queue({ oldestWaiting: { timestamp: NOW - 90_000 } }),
        ],
      ]),
      noRuns,
      NOW,
    );
    expect(sample(text, 'queue_failed_total{queue="sitemap"}')).toBe('2');
    expect(sample(text, 'queue_failed_total{queue="budget-snapshots"}')).toBe(
      '0',
    );
    expect(sample(text, 'queue_lag_seconds{queue="sitemap"}')).toBe('0');
    expect(sample(text, 'queue_lag_seconds{queue="budget-snapshots"}')).toBe(
      '90',
    );
    expect(text.match(/# TYPE queue_failed_total/g)).toHaveLength(1);
  });

  it('shows a recurring job that has not succeeded in time', async () => {
    const lastSuccess = NOW - 3 * 3_600_000;
    const text = await queueMetrics(
      new Map([['sitemap', queue()]]),
      {
        read: async () => [
          {
            queue: 'sitemap',
            id: 'sitemap-recurring',
            gapSeconds: 3600,
            lastSuccess,
          },
        ],
      },
      NOW,
    );
    const labels = '{queue="sitemap",schedule="sitemap-recurring"}';
    expect(
      sample(text, `recurring_job_last_success_timestamp_seconds${labels}`),
    ).toBe(String(lastSuccess / 1000));
    expect(sample(text, `recurring_job_longest_gap_seconds${labels}`)).toBe(
      '3600',
    );
  });
});

describe('mcpMetrics', () => {
  it('exposes the calls and the time of each tool', () => {
    expect(
      mcpMetrics({
        calls: [
          { tool: 'search', outcome: 'ok', count: 12 },
          { tool: 'search', outcome: 'timeout', count: 1 },
        ],
        time: [{ tool: 'search', milliseconds: 4250 }],
      }),
    ).toBe(
      [
        '# HELP mcp_tool_calls_total Calls of each MCP tool by how they ended.',
        '# TYPE mcp_tool_calls_total counter',
        'mcp_tool_calls_total{tool="search",outcome="ok"} 12',
        'mcp_tool_calls_total{tool="search",outcome="timeout"} 1',
        '# HELP mcp_tool_call_seconds_total Time spent on the calls of each MCP tool.',
        '# TYPE mcp_tool_call_seconds_total counter',
        'mcp_tool_call_seconds_total{tool="search"} 4.25',
        '',
      ].join('\n'),
    );
  });

  const scrape = (hgetall: () => Promise<Record<string, string>>) =>
    new QueueMetricsController(
      new Map([['og-images', queue({ failedTotal: 17 })]]) as never,
      noRuns as never,
      { hgetall } as never,
    ).metrics();

  it('is scraped with the queues, which do not depend on it', async () => {
    const failed = 'queue_failed_total{queue="og-images"} 17\n';
    const both = await scrape(async () => ({
      'calls/search/ok': '2',
      'ms/search': '1500',
    }));
    expect(both).toContain(failed);
    expect(both).toContain(
      '\nmcp_tool_calls_total{tool="search",outcome="ok"} 2',
    );
    expect(both).toContain(
      '\nmcp_tool_call_seconds_total{tool="search"} 1.5\n',
    );
    const queues = await scrape(() => Promise.reject(new Error('offline')));
    expect(queues).toContain(failed);
    expect(queues).not.toContain('mcp_');
  });
});
