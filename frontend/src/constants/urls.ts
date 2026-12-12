export const CONFIGURED_NETWORK_ID = Number(process.env.NEXT_PUBLIC_NETWORK_ID);
/** NetworkLabel value for the configured network: id 1 is mainnet. */
export const CONFIGURED_NETWORK =
  CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview';
export const CONFIGURED_NETWORK_NAME =
  process.env.NEXT_PUBLIC_NETWORK_MODE || '';
export const urls = {
  baseServerUrl: process.env.NEXT_PUBLIC_BASE_URL_API || '',
  govToolApiUrl: process.env.NEXT_PUBLIC_BASE_URL_GOVTOOL_API || '',
  ipfsGateway: process.env.NEXT_PUBLIC_IPFS_GATEWAY || '',
  publicIpfsGateway: 'https://ipfs.2lovelaces.com/cid/',
  pdfApiUrl: process.env.NEXT_PUBLIC_PDF_BASE_URL || '',
};
