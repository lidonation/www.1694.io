import { defineConfig } from 'cypress';

const network = process.env.PHASE8_NETWORK;
const drep = process.env.PHASE8_DREP;
if (network !== 'preview' && network !== 'mainnet') {
  throw new Error('PHASE8_NETWORK must be preview or mainnet');
}
if (!drep || !/^drep1[023456789acdefghjklmnpqrstuvwxyz]+$/.test(drep)) {
  throw new Error(
    'PHASE8_DREP must be a public DRep ID with votes on the site',
  );
}

export default defineConfig({
  retries: 0,
  expose: { network, drep },
  e2e: {
    baseUrl:
      network === 'preview' ? 'https://preview.1694.io' : 'https://1694.io',
    specPattern: 'cypress/preview/phase8-links.cy.ts',
    supportFile: false,
  },
});
