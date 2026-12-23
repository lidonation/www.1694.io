import type { ConfigService } from '@nestjs/config';

/** The public site's HTTPS origin chat messages link to, or undefined when unset or invalid. */
export function siteOrigin(config: ConfigService): string | undefined {
  const value = config.get<string>('NOTIFICATION_SITE_ORIGIN');
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
      ? url.origin
      : undefined;
  } catch {
    return undefined;
  }
}
