import { urls } from '@/constants/urls';

const gateway = new URL(urls.publicIpfsGateway);

export function actionAnchorLink(
  address: string | null,
): { href: string; ipfs: boolean } | null {
  if (!address) return null;
  let resource: string | undefined;
  if (/^ipfs:\/\//i.test(address)) {
    resource = address.slice(7).replace(/^ipfs\//i, '');
  } else {
    let source: URL;
    try {
      source = new URL(address);
    } catch {
      return null;
    }
    if (
      !['https:', 'http:'].includes(source.protocol) ||
      source.username ||
      source.password
    )
      return null;
    const subdomain = /^([a-z0-9-]+)\.ipfs\./i.exec(source.hostname);
    const path = /^\/ipfs\/(.*)/.exec(source.pathname);
    const ownResource =
      source.hostname === gateway.hostname &&
      source.pathname.startsWith(gateway.pathname)
        ? source.pathname.slice(gateway.pathname.length)
        : null;
    const suffix = source.search + source.hash;
    if (subdomain) resource = subdomain[1] + source.pathname + suffix;
    else if (path) resource = path[1] + suffix;
    else if (ownResource !== null) resource = ownResource + suffix;
    else return { href: source.href, ipfs: false };
  }
  const path = resource.split(/[?#]/, 1)[0];
  if (!/^[a-z0-9][a-z0-9-]*(?:\/|$)/i.test(path)) return null;
  try {
    for (const segment of path.split('/')) {
      const decoded = decodeURIComponent(segment);
      if (['.', '..'].includes(decoded) || /[\\/]/.test(decoded)) return null;
    }
    return { href: new URL(resource, gateway).href, ipfs: true };
  } catch {
    return null;
  }
}

/** Where an evidence file opens: `https` and IPFS only, because anyone can have typed it. */
export function evidenceLink(url: string | null): string | undefined {
  const href = actionAnchorLink(url)?.href;
  return href?.startsWith('https:') ? href : undefined;
}
