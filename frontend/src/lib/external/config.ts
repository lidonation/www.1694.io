import type { Explorer, ExplorerKind, Network } from './types';

type ExplorerConfig = {
  name: string;
  hosts: Record<Network, string>;
  paths: Record<Network, Partial<Record<ExplorerKind, string>>>;
};

export const externalConfig: {
  internalHosts: readonly string[];
  internalPageAvailable: boolean;
  internalActionPath: string;
  govtoolPaths: {
    home: string;
    registerDrep: string;
    discussion: string;
    budgetDiscussion: string;
    action: string;
  };
  catalystExplorerSearch: string;
  adastatActionPath: string;
  govtool: Record<Network, string>;
  explorers: Record<Explorer, ExplorerConfig>;
} = {
  // Hosts whose HTTPS links stay in-app; fixed, so server and browser agree.
  internalHosts: ['www.1694.io', '1694.io'],
  internalPageAvailable: true,
  internalActionPath: '/cardano-governance-actions/',
  govtoolPaths: {
    home: '/',
    registerDrep: '/register_drep',
    discussion: '/proposal_discussion',
    budgetDiscussion: '/budget_discussion/',
    action: '/governance_actions/',
  },
  catalystExplorerSearch: 'https://www.lidonation.com/en/catalyst-explorer',
  adastatActionPath: '/governances/',
  govtool: {
    mainnet: 'https://gov.tools',
    preview: 'https://preview.gov.tools',
  },
  explorers: {
    cardanoscan: {
      name: 'Cardanoscan',
      hosts: {
        mainnet: 'https://cardanoscan.io',
        preview: 'https://preview.cardanoscan.io',
      },
      paths: {
        mainnet: {
          transaction: '/transaction/',
          stakeAddress: '/stakekey/',
          address: '/address/',
          drep: '/drep/',
        },
        preview: {
          transaction: '/transaction/',
          stakeAddress: '/stakekey/',
          address: '/address/',
          drep: '/drep/',
        },
      },
    },
    cexplorer: {
      name: 'Cexplorer',
      hosts: {
        mainnet: 'https://cexplorer.io',
        preview: 'https://preview.cexplorer.io',
      },
      paths: {
        mainnet: {
          transaction: '/tx/',
          stakeAddress: '/stake/',
          address: '/address/',
          drep: '/drep/',
        },
        preview: {
          transaction: '/tx/',
          stakeAddress: '/stake/',
          address: '/address/',
          drep: '/drep/',
        },
      },
    },
    adastat: {
      name: 'AdaStat',
      hosts: {
        mainnet: 'https://adastat.net',
        preview: 'https://preview.adastat.net',
      },
      paths: {
        mainnet: {
          transaction: '/transactions/',
          stakeAddress: '/accounts/',
          address: '/addresses/',
          drep: '/dreps/',
        },
        preview: {
          transaction: '/transactions/',
          stakeAddress: '/accounts/',
          address: '/addresses/',
          drep: '/dreps/',
        },
      },
    },
  },
};
