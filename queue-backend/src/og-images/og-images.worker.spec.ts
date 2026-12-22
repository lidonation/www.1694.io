import { afterEach, describe, expect, it, vi } from 'vitest';
import { ogTranslations } from './og-images.worker';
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
