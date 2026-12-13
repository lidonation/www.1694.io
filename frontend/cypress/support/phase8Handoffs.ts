type Network = 'preview' | 'mainnet';

const mainnetHosts = [
  '1694.io',
  'gov.tools',
  'adastat.net',
  'cardanoscan.io',
  'cexplorer.io',
];
const previewHosts = mainnetHosts.map((host) => `preview.${host}`);

export function checkHandoffs(document: Document, network: Network) {
  const wrongHosts = network === 'preview' ? mainnetHosts : previewHosts;
  const hosts = new Set<string>();
  const violations: string[] = [];
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
    'a[href]',
  )) {
    const url = new URL(anchor.href, document.baseURI);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '');
    if (host === document.location.hostname) continue;
    hosts.add(host);
    if (!wrongHosts.includes(host)) continue;
    // Only labelled editorial governance sources within the CIP reader are exempt.
    if (
      network === 'preview' &&
      document.location.pathname === '/en/learn/cip-1694' &&
      host === 'gov.tools' &&
      (url.pathname.startsWith('/governance_actions/') ||
        url.pathname.startsWith('/outcomes/governance_actions/')) &&
      anchor.closest(
        '[aria-labelledby="ongoing-workstreams"] [aria-label^="Sources for "]',
      ) &&
      /\bMainnet\b/i.test(anchor.textContent ?? '')
    )
      continue;
    violations.push(anchor.getAttribute('href')!);
  }
  return { hosts: [...hosts].sort(), violations };
}
