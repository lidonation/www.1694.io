import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { useGetDRepParticipationQuery } from '@/hooks/useGetDRepParticipationQuery';
import { useGetDRepGovActionsVotesQuery } from '@/hooks/useGetDRepGovActionsVotesQuery';
import { useGetDRepDelegatorsQuery } from '@/hooks/useGetDRepDelegators';
import axiosInstance from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

const script =
  'drep_script1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknj5wf0ec';
const key = 'drep1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknjmv589e';

test.each([
  [
    'CIP-129 script',
    'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx',
    script,
  ],
  [
    'CIP-129 hex script',
    '23429b12461640cefd3a4a192f7c531d8f6c6d33610b727f481eb22d39',
    script,
  ],
  ['CIP-105 script', script, script],
  ['CIP-105 key with the same hash', key, key],
])('public profile reads preserve the %s credential', async (_, id, lookup) => {
  vi.mocked(axiosInstance.get)
    .mockReset()
    .mockResolvedValue({ data: { nextCursor: null } });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const { unmount } = renderHook(
    () => {
      useGetSingleDRepQuery(id);
      useGetDRepMetadataQuery(id);
      useGetDRepParticipationQuery(id);
      useGetDRepGovActionsVotesQuery(id);
      useGetDRepDelegatorsQuery(id, 'desc');
    },
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  try {
    await waitFor(() =>
      expect(
        vi
          .mocked(axiosInstance.get)
          .mock.calls.map(([path]) => path.replace(/^\//, ''))
          .sort(),
      ).toEqual(
        [
          'delegators',
          'gov-actions-votes',
          'governance-participation',
          'metadata',
          'voter',
        ].map((resource) => `dreps/${lookup}/${resource}`),
      ),
    );
  } finally {
    unmount();
    client.clear();
  }
});
