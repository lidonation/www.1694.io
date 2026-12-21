import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  SurveyOfflineProgress,
  SurveyWalletProgress,
} from '@/components/surveys/SurveyPublishOutcome';
import type { SurveyAnswerTransaction } from '@/services/requests/surveyBuilder';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../../messages/en.json';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/surveys',
}));

const txHash = 'a'.repeat(64);
const copy = {
  confirmed: null,
  submitted: 'Checking your answer transaction.',
  offline: 'sent',
  title: 'Sign offline',
};

function mount(node: ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());

test('an offline-signed answer reports its confirmation once, so the page can show it', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { transactions: [{ txHash, state: 'confirmed' }] },
  });
  const onConfirmed = vi.fn();
  mount(
    <SurveyOfflineProgress
      build={{ batchId: 'batch-1', txHash }}
      credential="drep1"
      reset={vi.fn()}
      copy={copy}
      onConfirmed={onConfirmed}
    />,
  );
  await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith(txHash));
  expect(axiosInstance.get).toHaveBeenCalledWith(
    '/voting-center/role-votes/batches/batch-1',
  );
  expect(onConfirmed).toHaveBeenCalledTimes(1);
});

test('an offline answer still in flight shows progress and reports nothing yet', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { transactions: [{ txHash, state: 'submitted' }] },
  });
  const onConfirmed = vi.fn();
  mount(
    <SurveyOfflineProgress
      build={{ batchId: 'batch-1', txHash }}
      credential="drep1"
      reset={vi.fn()}
      copy={copy}
      onConfirmed={onConfirmed}
    />,
  );
  expect(
    await screen.findByText('Checking your answer transaction.'),
  ).toBeVisible();
  expect(onConfirmed).not.toHaveBeenCalled();
});

test('a wallet-signed answer keeps reporting its confirmation once', async () => {
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { txHash, state: 'confirmed' },
  });
  const onConfirmed = vi.fn();
  mount(
    <SurveyWalletProgress
      build={{ txHash } as SurveyAnswerTransaction}
      reset={vi.fn()}
      copy={{ confirmed: null }}
      onConfirmed={onConfirmed}
    />,
  );
  await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith(txHash));
  expect(onConfirmed).toHaveBeenCalledTimes(1);
});
