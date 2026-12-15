export const headerDestinations = {
  home: '/',
  dreps: '/dreps/list',
  offChain: '/cardano-governance-proposals',
  onChain: '/cardano-governance-actions',
  surveys: '/cardano-governance-surveys',
  analytics: '/analytics',
  pulse: '/cardano-governance-pulse',
  aboutDreps: '/dreps',
  cip1694: '/learn/cip-1694',
  constitution: '/learn/cardano-governance-constitution',
} as const;

export const accountDestinations = {
  myDonations: '/my-donations',
  votingCenter: '/voting-center',
  profile: (id: string) => `/dreps/${encodeURIComponent(id)}`,
  voter: (id: string) => `/voters/${encodeURIComponent(id)}`,
  claim: (id?: string | null) =>
    id
      ? `/dreps/workflow/profile/new?drep=${encodeURIComponent(id)}`
      : '/dreps/list',
  edit: '/dreps/workflow/profile/update/step1',
  note: '/dreps/workflow/notes/new',
  noteFor: (id: string) =>
    `/dreps/workflow/notes/new?drep=${encodeURIComponent(id)}`,
};
