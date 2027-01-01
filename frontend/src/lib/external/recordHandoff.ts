import { externalConfig } from './config';
import type { Handoff } from './types';

// Editorial HTTP(S) links share the same handoff contract as explorer links.
export function recordHandoff(
  address: string,
  destination: string,
): Handoff | undefined {
  try {
    const url = new URL(address);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return undefined;
    const internal =
      url.protocol === 'https:' &&
      !url.pathname.startsWith('//') &&
      externalConfig.internalHosts.includes(url.hostname) &&
      !url.port;
    return {
      href: internal ? `${url.pathname}${url.search}${url.hash}` : url.href,
      destination,
      external: !internal,
      govtoolOnly: false,
    };
  } catch {
    return undefined;
  }
}

/** The site a link leads to, as a reader names it. */
export const siteOf = (url: string) => hostOf(url).replace(/^www\./, '');

/** Empty for an address that cannot be read. */
export function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
