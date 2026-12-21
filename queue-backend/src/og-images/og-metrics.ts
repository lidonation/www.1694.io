import { InjectQueue } from '@nestjs/bullmq';
import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import { OG_QUEUE } from './queue';

/** The slice of the BullMQ queue the metrics read. */
export type OgMetricsQueue = Pick<
  Queue,
  'getJobCounts' | 'getMetrics' | 'getJobs'
>;

type Timed =
  { timestamp: number; delay?: number; opts?: { delay?: number } } | undefined;

/** BullMQ zeroes `delay` when it promotes a job; `opts.delay` keeps the hold. */
const dueAt = (job: Timed) =>
  job
    ? job.timestamp + (job.opts?.delay ?? job.delay ?? 0)
    : Number.POSITIVE_INFINITY;

/**
 * Prometheus text for the og-images queue (#802), read from Redis so every
 * replica reports the same figures:
 * - `og_images_failed_total`: renders that failed every attempt, counted by
 *   BullMQ's queue metrics (the worker enables them), so restarts and the
 *   capped failed list never hide a failure.
 * - `og_images_lag_seconds`: how long the oldest due render has been waiting
 *   to start. A delayed render past its time counts too: only a running
 *   worker promotes it, so this also catches a stopped worker.
 */
export async function ogQueueMetrics(
  queue: OgMetricsQueue,
  now = Date.now(),
): Promise<string> {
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
  const state = (name: string, key: string) =>
    `og_images_jobs{state="${name}"} ${counts[key] ?? 0}`;
  return [
    '# HELP og_images_jobs Renders on the og-images queue by state.',
    '# TYPE og_images_jobs gauge',
    state('waiting', 'wait'),
    state('active', 'active'),
    state('delayed', 'delayed'),
    state('failed', 'failed'),
    '# HELP og_images_failed_total Renders that failed every attempt.',
    '# TYPE og_images_failed_total counter',
    `og_images_failed_total ${failed.meta.count}`,
    '# HELP og_images_lag_seconds Seconds the oldest due render has waited to start.',
    '# TYPE og_images_lag_seconds gauge',
    `og_images_lag_seconds ${Math.floor(lag)}`,
    '',
  ].join('\n');
}

/** Scraped by the chart's PodMonitor (`templates/queue.monitoring.yaml`). */
@Controller('metrics')
export class OgMetricsController {
  constructor(@InjectQueue(OG_QUEUE) private readonly queue: Queue) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async metrics() {
    try {
      return await ogQueueMetrics(this.queue);
    } catch {
      // A failed scrape fires the absent-metrics alert; no log per scrape.
      throw new ServiceUnavailableException('og-images queue unreadable');
    }
  }
}
