export const CONFIGURED_NETWORK_ID = Number(process.env.NEXT_PUBLIC_NETWORK_ID);
/** NetworkLabel value for the configured network: id 1 is mainnet. */
export const CONFIGURED_NETWORK =
  CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview';
export const CONFIGURED_NETWORK_NAME =
  process.env.NEXT_PUBLIC_NETWORK_MODE || '';
export const urls = {
  baseServerUrl: process.env.NEXT_PUBLIC_BASE_URL_API || '',
  govToolUrl: process.env.NEXT_PUBLIC_BASE_URL_GOVTOOL || '',
  govToolApiUrl: process.env.NEXT_PUBLIC_BASE_URL_GOVTOOL_API || '',
  cexplorerUrl: process.env.NEXT_PUBLIC_BASE_URL_EXPLORER || '',
  ipfsGateway: process.env.NEXT_PUBLIC_IPFS_GATEWAY || '',
  adaStatUrl: process.env.NEXT_PUBLIC_BASE_URL_ADASTAT || '',
  pdfApiUrl: process.env.NEXT_PUBLIC_PDF_BASE_URL || '',
};

export const GOVTOOL_REGISTRATION_URLS = {
  mainnet: 'https://gov.tools',
  preview: 'https://preview.gov.tools',
};
