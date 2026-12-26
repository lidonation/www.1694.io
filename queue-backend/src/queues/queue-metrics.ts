import {
  Controller,
  Get,
  Header,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { readMcpUsage, type McpUsage } from '../upkeep/shared/mcp/mcp-usage';
import { RecurringRuns } from './recurring-runs';

export const ALL_QUEUES = Symbol('ALL_QUEUES');
export const MCP_USAGE_REDIS = Symbol('MCP_USAGE_REDIS');

/** The slice of a BullMQ queue the metrics read. */
export type MetricsQueue = Pick<
  Queue,
  'getJobCounts' | 'getMetrics' | 'getJobs'
>;

type Timed =
  | {
      timestamp: number;
      processedOn?: number;
      delay?: number;
      opts?: { delay?: number };
    }
  | undefined;

/**
 * BullMQ zeroes `delay` when it promotes a job; `opts.delay` keeps the first
 * hold. A job that already started was put back with a new `delay`. BullMQ does
 * not keep when that was, so its lag also includes the time its last run took.
 */
const dueAt = (job: Timed) => {
  if (!job) return Number.POSITIVE_INFINITY;
  if (job.processedOn) return job.processedOn + (job.delay ?? 0);
  return job.timestamp + (job.opts?.delay ?? job.delay ?? 0);
};

async function queueFigures(name: string, queue: MetricsQueue, now: number) {
  const [counts, failed, [oldestWaiting], [nextDelayed]] = await Promise.all([
    queue.getJobCounts('wait', 'active', 'delayed', 'failed'),
    queue.getMetrics('failed', 0, 0),
    queue.getJobs(['wait'], 0, 0, true),
    queue.getJobs(['delayed'], 0, 0, true),
  ]);
  const due = Math.min(
    dueAt(oldestWaiting as Timed),
    dueAt(nextDelayed as Timed),
  );
  const lag = Number.isFinite(due) ? Math.max(0, (now - due) / 1000) : 0;
  const state = (label: string, key: string) =>
    `queue_jobs{queue="${name}",state="${label}"} ${counts[key] ?? 0}`;
  return {
    jobs: [
      state('waiting', 'wait'),
      state('active', 'active'),
      state('delayed', 'delayed'),
      state('failed', 'failed'),
    ],
    failed: `queue_failed_total{queue="${name}"} ${failed.meta.count}`,
    lag: `queue_lag_seconds{queue="${name}"} ${Math.floor(lag)}`,
  };
}

const family = (name: string, type: string, help: string, samples: string[]) =>
  samples.length
    ? [`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...samples]
    : [];

/**
 * Prometheus text for every queue and recurring job (#807), read from Redis so
 * every replica reports the same figures:
 * - `queue_failed_total`: jobs that failed every attempt, counted by BullMQ's
 *   queue metrics (`WORKER_METRICS` enables them), so restarts and the capped
 *   failed list never hide a failure.
 * - `queue_lag_seconds`: how long the oldest due job has been waiting to
 *   start. A delayed job past its time counts too: only a running worker
 *   promotes it, so this also catches a stopped worker.
 * - `recurring_job_last_success_timestamp_seconds`: read with the longest gap
 *   in the schedule, it shows a job that stopped succeeding.
 */
export async function queueMetrics(
  queues: ReadonlyMap<string, MetricsQueue>,
  runs: Pick<RecurringRuns, 'read'>,
  now = Date.now(),
): Promise<string> {
  const [figures, recurring] = await Promise.all([
    Promise.all(
      [...queues].map(([name, queue]) => queueFigures(name, queue, now)),
    ),
    runs.read(now),
  ]);
  const perSchedule = (
    metric: string,
    value: (run: (typeof recurring)[number]) => number,
  ) =>
    recurring.map(
      (run) =>
        `${metric}{queue="${run.queue}",schedule="${run.id}"} ${value(run)}`,
    );
  return [
    ...family(
      'queue_jobs',
      'gauge',
      'Jobs on the queue by state.',
      figures.flatMap(({ jobs }) => jobs),
    ),
    ...family(
      'queue_failed_total',
      'counter',
      'Jobs that failed every attempt.',
      figures.map(({ failed }) => failed),
    ),
    ...family(
      'queue_lag_seconds',
      'gauge',
      'Seconds the oldest due job has waited to start.',
      figures.map(({ lag }) => lag),
    ),
    ...family(
      'recurring_job_last_success_timestamp_seconds',
      'gauge',
      'When the job last succeeded, or was first watched if it never has.',
      perSchedule('recurring_job_last_success_timestamp_seconds', (run) =>
        Math.floor(run.lastSuccess / 1000),
      ),
    ),
    ...family(
      'recurring_job_longest_gap_seconds',
      'gauge',
      'Longest time the schedule leaves between two runs.',
      perSchedule('recurring_job_longest_gap_seconds', (run) => run.gapSeconds),
    ),
    '',
  ].join('\n');
}

/** Prometheus text for the MCP tools (#859), which the API counts in Redis. */
export const mcpMetrics = ({ calls, time }: McpUsage): string =>
  [
    ...family(
      'mcp_tool_calls_total',
      'counter',
      'Calls of each MCP tool by how they ended.',
      calls.map(
        ({ tool, outcome, count }) =>
          `mcp_tool_calls_total{tool="${tool}",outcome="${outcome}"} ${count}`,
      ),
    ),
    ...family(
      'mcp_tool_call_seconds_total',
      'counter',
      'Time spent on the calls of each MCP tool.',
      time.map(
        ({ tool, milliseconds }) =>
          `mcp_tool_call_seconds_total{tool="${tool}"} ${milliseconds / 1000}`,
      ),
    ),
    '',
  ].join('\n');

/** Scraped by the chart's PodMonitor (`templates/queue.monitoring.yaml`). */
@Controller('metrics')
export class QueueMetricsController {
  constructor(
    @Inject(ALL_QUEUES) private readonly queues: ReadonlyMap<string, Queue>,
    private readonly runs: RecurringRuns,
    @Inject(MCP_USAGE_REDIS) private readonly mcpUsage: Redis,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async metrics() {
    try {
      const [queues, tools] = await Promise.all([
        queueMetrics(this.queues, this.runs),
        // The queue alerts must not depend on the tool counts.
        readMcpUsage(this.mcpUsage)
          .then(mcpMetrics)
          .catch(() => ''),
      ]);
      return queues + tools;
    } catch {
      // A failed scrape fires the missing-metrics alert; no log per scrape.
      throw new ServiceUnavailableException('queues unreadable');
    }
  }
}
