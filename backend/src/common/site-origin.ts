/** Public site origin for a Cardano network: Mainnet is www.1694.io, every test network is served by Preview. */
export const siteOrigin = (network: string) =>
  network === 'mainnet' ? 'https://www.1694.io' : 'https://preview.1694.io';

/** Public origin of the API for a Cardano network. */
export const apiOrigin = (network: string) =>
  network === 'mainnet' ? 'https://api.1694.io' : 'https://preview-api.1694.io';
