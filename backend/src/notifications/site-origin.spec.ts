import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { siteOrigin } from './shared/site-origin';

const origin = (value?: string) =>
  siteOrigin(new ConfigService({ NOTIFICATION_SITE_ORIGIN: value }));

describe('siteOrigin', () => {
  it('accepts a bare HTTPS origin', () => {
    expect(origin('https://preview.1694.io')).toBe('https://preview.1694.io');
    expect(origin('https://www.1694.io/')).toBe('https://www.1694.io');
  });

  it.each([
    undefined,
    'http://www.1694.io',
    'https://user:pass@www.1694.io',
    'https://www.1694.io/path',
    'https://www.1694.io/?q=1',
    'not a url',
  ])('rejects %s', (value) => {
    expect(origin(value)).toBeUndefined();
  });
});
