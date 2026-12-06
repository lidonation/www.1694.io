/** Public site origin for a Cardano network: Mainnet is www.1694.io, every test network is served by Preview. */
export const siteOrigin = (network: string) =>
  network === 'mainnet' ? 'https://www.1694.io' : 'https://preview.1694.io';
