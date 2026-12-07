import { screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';
import { EntityPendingTies } from '@/components/entities/EntityPendingTies';
import { renderUi } from '../ui/helpers';
afterEach(() => vi.unstubAllGlobals());
test('pending requests stay in the private Linked wallets area, removed when the server no longer lists them', async () => {
  const row = {
    id: '12345678-1234-4234-8234-123456789012',
    submittedAt: '2026-12-07T10:00:00Z',
    action: {
      ref: 'a'.repeat(64) + '#1',
      id: 'gov_action1test',
      title: 'Training',
    },
  };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([row]))
      .mockResolvedValueOnce(Response.json([])),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderUi(
    <QueryClientProvider client={client}>
      <EntityPendingTies slug="kijani-labs" cacheScope="account-a" />
    </QueryClientProvider>,
  );
  await screen.findByRole('link', { name: 'Training' });
  expect(screen.getByText('Waiting for a person at Lido Nation')).toBeVisible();
  await client.invalidateQueries({
    queryKey: ['entity-pending-ties', 'kijani-labs', 'account-a'],
  });
  await waitFor(() =>
    expect(screen.queryByRole('link', { name: 'Training' })).toBeNull(),
  );
});
