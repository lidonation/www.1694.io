import { headerDestinations } from './header.types';

export const mobileDestinations = {
  ...headerDestinations,
  mbos: '/cardano-mbos-groups',
  entities: '/cardano-funded-entities',
} as const;

export type MobileDestination = keyof typeof mobileDestinations;

export const mobileGroups = {
  proposals: ['offChain', 'onChain'],
  learn: ['aboutDreps', 'cip1694', 'constitution'],
} as const;

export const mobileAccountRoutes = {
  profile: (id: string) => `/dreps/${encodeURIComponent(id)}`,
  editProfile: '/dreps/workflow/profile/update/step1',
  writeNote: '/dreps/workflow/notes/new',
  claimProfile: headerDestinations.dreps,
  voter: (address: string) => `/voters/${encodeURIComponent(address)}`,
} as const;

export const mobileElsewhere = {
  govToolMainnet: 'https://gov.tools',
  govToolPreview: 'https://preview.gov.tools',
  cardano: 'https://cardano.org',
  intersect: 'https://www.intersectmbo.org',
} as const;
