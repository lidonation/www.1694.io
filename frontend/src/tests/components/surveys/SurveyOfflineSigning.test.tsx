import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { SurveyOfflineSigning } from '@/components/surveys/SurveyOfflineSigning';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../../messages/en.json';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));
const txHash = 'a'.repeat(64);
const onSent = vi.fn();
const reset = vi.fn();

function mount(state: string) {
  vi.mocked(axiosInstance.get).mockResolvedValue({
    data: { transactions: [{ txHash, state }] },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <SurveyOfflineSigning
          build={{ batchId: 'batch-1', txHash }}
          credential="drep1"
          note="Sent once it is signed"
          onSent={onSent}
          reset={reset}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());

test.each(['pending', 'submitted', 'confirmed'])(
  'a %s transaction is handed over once',
  async (state) => {
    mount(state);
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(txHash));
    expect(axiosInstance.get).toHaveBeenCalledWith(
      '/voting-center/role-votes/batches/batch-1',
    );
    expect(onSent).toHaveBeenCalledOnce();
  },
);

test.each(['expired', 'rejected'])(
  'a %s transaction goes back to the review instead',
  async (state) => {
    mount(state);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to review' }),
    );
    expect(reset).toHaveBeenCalledOnce();
    expect(onSent).not.toHaveBeenCalled();
  },
);
