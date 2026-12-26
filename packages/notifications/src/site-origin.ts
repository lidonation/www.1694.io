import type { ConfigService } from '@nestjs/config';

/** `value` when it is a bare HTTPS origin, or undefined. */
export function httpsOrigin(value: string | undefined): string | undefined {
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

/** The public site's HTTPS origin chat messages link to, or undefined when unset or invalid. */
export const siteOrigin = (config: ConfigService) =>
  httpsOrigin(config.get<string>('NOTIFICATION_SITE_ORIGIN'));
