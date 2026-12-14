import { entityDirectoryPath } from '@/lib/entityRoutes';
import { headerDestinations } from './header.types';

export const mobileDestinations = {
  ...headerDestinations,
  mbos: '/cardano-mbos-groups',
  entities: entityDirectoryPath,
} as const;

export type MobileDestination = keyof typeof mobileDestinations;

export const mobileGroups = {
  proposals: ['offChain', 'onChain', 'surveys'],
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
  cardano: 'https://cardano.org',
  intersect: 'https://www.intersectmbo.org',
} as const;
