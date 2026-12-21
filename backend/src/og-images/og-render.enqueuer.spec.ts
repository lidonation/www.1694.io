import { describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import { OgRenderEnqueuer } from './og-render.enqueuer';

describe('OgRenderEnqueuer', () => {
  it('queues one throttled, per-object render for a change event', async () => {
    const add = vi.fn().mockResolvedValue(undefined);
    const enqueuer = new OgRenderEnqueuer({ add } as unknown as Queue);
    expect(await enqueuer.changed('drep', 'drep1abc', 5000)).toBe(true);
    expect(add).toHaveBeenCalledWith(
      'og-render',
      { type: 'drep', id: 'drep1abc', source: 'event' },
      expect.objectContaining({
        delay: 5000,
        deduplication: { id: 'og:drep:drep1abc', keepLastIfActive: true },
      }),
    );
  });

  it('never throws into the calling sync when Redis is down', async () => {
    const add = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const enqueuer = new OgRenderEnqueuer({ add } as unknown as Queue);
    await expect(enqueuer.changed('drep', 'drep1abc')).resolves.toBe(false);
  });
});
