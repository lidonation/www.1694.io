import type { MouseEventHandler, ReactNode } from 'react';

export type HeaderTriggerProps = {
  onClick: MouseEventHandler<HTMLButtonElement>;
  'aria-expanded': boolean;
  'aria-controls'?: string;
};

export type HeaderTrigger = (props: HeaderTriggerProps) => ReactNode;

export const headerDestinations = {
  home: '/',
  dreps: '/dreps/list',
  offChain: '/cardano-governance-proposals',
  onChain: '/cardano-governance-actions',
  analytics: '/analytics',
  pulse: '/cardano-governance-pulse',
  aboutDreps: '/dreps',
  cip1694: '/learn/cip-1694',
  constitution: '/learn/cardano-governance-constitution',
} as const;

export const accountDestinations = {
  profile: (id: string) => `/dreps/${encodeURIComponent(id)}`,
  voter: (id: string) => `/voters/${encodeURIComponent(id)}`,
  claim: (id?: string | null) =>
    id
      ? `/dreps/workflow/profile/new?drep=${encodeURIComponent(id)}`
      : '/dreps/list',
  edit: '/dreps/workflow/profile/update/step1',
  note: '/dreps/workflow/notes/new',
};
