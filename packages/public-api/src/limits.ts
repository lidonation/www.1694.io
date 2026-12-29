/** Limits of `/v1` for one client, on all pods together. The docs also state them. */
export const PUBLIC_API_LIMITS = [
  { name: 'burst', requests: 20, seconds: 10 },
  { name: 'day', requests: 5000, seconds: 24 * 60 * 60 },
] as const;
