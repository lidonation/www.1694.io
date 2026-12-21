import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import {
  FUNDED_ENTITY_FINGERPRINTS_SQL,
  FUNDED_ENTITY_RECIPIENTS_SQL,
  FundedEntityLinks,
  FundedEntityOgWatch,
} from './funded-entity-og.watch';
import type { OgRenderEnqueuer } from './og-render.enqueuer';
import { FUNDED_ENTITY_OG_THROTTLE_MS, OG_TYPE_NAMES } from './queue';

const config = (network = 'mainnet') =>
  ({ get: () => network }) as unknown as ConfigService;

function setup(prints: Map<string, string>) {
  const state = { prints };
  const links = {
    fingerprints: vi.fn(async () => state.prints),
    recipients: vi.fn(async (): Promise<string[]> => []),
  };
  const enqueuer = { changed: vi.fn(async () => true) };
  const watch = new FundedEntityOgWatch(
    links as unknown as FundedEntityLinks,
    enqueuer as unknown as OgRenderEnqueuer,
  );
  return { state, links, enqueuer, watch };
}

describe('funded entity OG edit watch', () => {
  it('names a registered OG type held five minutes', () => {
    expect(OG_TYPE_NAMES).toContain('funded-entity');
    expect(FUNDED_ENTITY_OG_THROTTLE_MS).toBe(5 * 60_000);
  });

  it('records a baseline, then queues each entity whose drawn fields changed, once', async () => {
    const { state, enqueuer, watch } = setup(
      new Map([
        ['guild', 'a'],
        ['office', 'b'],
      ]),
    );
    await expect(watch.tick()).resolves.toEqual([]);
    state.prints = new Map([
      ['guild', 'a2'],
      ['office', 'b'],
      ['newcomer', 'c'],
    ]);
    await expect(watch.tick()).resolves.toEqual(['guild', 'newcomer']);
    await expect(watch.tick()).resolves.toEqual([]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(2);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      'funded-entity',
      'guild',
      FUNDED_ENTITY_OG_THROTTLE_MS,
    );
  });

  it('keeps its last view when the registry cannot be read', async () => {
    const { state, links, enqueuer, watch } = setup(new Map([['guild', 'a']]));
    await watch.tick();
    links.fingerprints.mockRejectedValueOnce(new Error('db down'));
    await expect(watch.tick()).resolves.toEqual([]);
    state.prints = new Map([['guild', 'a2']]);
    await expect(watch.tick()).resolves.toEqual(['guild']);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });
});

describe('funded entity registry links', () => {
  it('reads recipients for the deployment network with a lower-case ref', async () => {
    const db = { query: vi.fn(async () => [{ slug: 'guild' }]) };
    const links = new FundedEntityLinks(
      db as unknown as DataSource,
      config('preview'),
    );
    await expect(links.recipients(`${'A'.repeat(64)}#0`)).resolves.toEqual([
      'guild',
    ]);
    expect(db.query).toHaveBeenCalledWith(FUNDED_ENTITY_RECIPIENTS_SQL, [
      'preview',
      `${'a'.repeat(64)}#0`,
    ]);
  });

  it('counts only recipient ties, so an administered withdrawal never re-renders', () => {
    expect(FUNDED_ENTITY_RECIPIENTS_SQL).toMatch(/t\.role='recipient'/);
    expect(FUNDED_ENTITY_FINGERPRINTS_SQL).toMatch(/t\.role='recipient'/);
  });

  it('refuses to guess the network', async () => {
    const db = { query: vi.fn() };
    const links = new FundedEntityLinks(
      db as unknown as DataSource,
      config('unset'),
    );
    await expect(links.fingerprints()).rejects.toThrow(/network/);
    expect(db.query).not.toHaveBeenCalled();
  });
});
