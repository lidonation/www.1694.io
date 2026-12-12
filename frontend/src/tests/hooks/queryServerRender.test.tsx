/** @vitest-environment node */
import { test, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';

vi.mock('@/services/requests/getGeneralMetrics', () => ({
  getMetrics: vi.fn(),
}));
vi.mock('@/services/requests/getAdaHolderCurrentDelegation', () => ({
  getAdaHolderCurrentDelegation: vi.fn(),
}));

function Probe({ stakeKey }: { stakeKey?: string }) {
  const { isMetricsLoading } = useGetMetricsQuery();
  const { isCurrentDelegationLoading } =
    useGetAdaHolderCurrentDelegationQuery(stakeKey);
  return (
    <p>
      metrics:{String(isMetricsLoading)} delegation:
      {String(isCurrentDelegationLoading)}
    </p>
  );
}

// The browser's first render reports an enabled query as loading, so the
// server must too, or hydration fails and the tree re-renders on the client.
test('server render reports enabled queries as loading and disabled ones as not', () => {
  const html = renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>,
  );
  expect(html.replace(/<!-- -->/g, '')).toContain(
    'metrics:true delegation:false',
  );
});
