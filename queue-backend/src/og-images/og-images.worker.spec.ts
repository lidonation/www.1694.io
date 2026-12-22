import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OgImagesWorker,
  ogCleanupDeletes,
  ogTranslations,
  scheduleOgCleanup,
} from './og-images.worker';
import { OG_LOCALES } from './queue';

describe('OG_TRANSLATIONS_ENABLED', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('draws every language besides English only when exactly true', () => {
    vi.stubEnv('OG_TRANSLATIONS_ENABLED', 'true');
    expect(ogTranslations()).toEqual(
      OG_LOCALES.filter((locale) => locale !== 'en'),
    );
  });

  it.each([undefined, '', 'false', '1', 'TRUE'])(
    'draws English alone for %s',
    (value) => {
      vi.stubEnv('OG_TRANSLATIONS_ENABLED', value);
      expect(ogTranslations()).toEqual([]);
    },
  );
});

describe('og-cleanup job', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is scheduled once a day', async () => {
    const upsertJobScheduler = vi.fn();
    await scheduleOgCleanup({ upsertJobScheduler });
    expect(upsertJobScheduler).toHaveBeenCalledExactlyOnceWith(
      'og-cleanup',
      { pattern: '50 4 * * *' },
      expect.objectContaining({ name: 'og-cleanup' }),
    );
  });

  it.each([
    [undefined, false],
    ['', false],
    ['1', false],
    ['true', true],
  ])('with the switch set to %s, deletes: %s', async (value, deletes) => {
    vi.stubEnv('OG_CLEANUP_DELETES_ENABLED', value);
    expect(ogCleanupDeletes()).toBe(deletes);
    const cleanup = vi.fn().mockResolvedValue({ deletes });
    const worker = new OgImagesWorker([], {} as never, { cleanup } as never);
    await worker.process({ name: 'og-cleanup' } as never);
    expect(cleanup).toHaveBeenCalledExactlyOnceWith({ deletes });
  });
});
