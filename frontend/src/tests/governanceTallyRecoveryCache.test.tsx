import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { GovernanceTallyRecovery } from '@/components/governance/GovernanceTallyRecovery';
import messages from '../../messages/en.json';
import { votesRow } from './fixtures/votes';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

test('a list card never seeds the canonical proposal-tally cache with its row', () => {
  const client = new QueryClient();
  const row = votesRow(0);
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <GovernanceTallyRecovery
          proposalId={row.proposal_id}
          tally={row}
          infoAction={false}
          muted={false}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  expect(
    client.getQueryData(['governanceTally', row.proposal_id]),
  ).toBeUndefined();
});
