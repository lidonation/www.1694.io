import { readPublicEnv } from '@/lib/publicEnv';

export const CONFIGURED_NETWORK_ID_RAW = process.env.NEXT_PUBLIC_NETWORK_ID;
export const CONFIGURED_NETWORK_ID = Number(CONFIGURED_NETWORK_ID_RAW);
/** NetworkLabel value for the configured network: id 1 is mainnet. */
export const CONFIGURED_NETWORK =
  CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview';
export const CONFIGURED_NETWORK_NAME =
  process.env.NEXT_PUBLIC_NETWORK_MODE || '';
/**
 * Deployment URLs are read on every access from the document config (browser)
 * or the request-time env (server), never inlined into immutable chunks (#735).
 */
export const urls = {
  get baseServerUrl() {
    return readPublicEnv('apiBase');
  },
  get govToolApiUrl() {
    return readPublicEnv('govToolApi');
  },
  get ipfsGateway() {
    return readPublicEnv('ipfsGateway');
  },
  publicIpfsGateway: 'https://ipfs.2lovelaces.com/cid/',
  get pdfApiUrl() {
    return readPublicEnv('pdfApi');
  },
};
