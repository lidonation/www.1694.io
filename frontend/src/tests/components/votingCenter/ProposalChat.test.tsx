import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { ProposalChat } from '@/components/votingCenter/ProposalChat';
import en from '../../../../messages/en.json';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));
const actionRef = `${'a'.repeat(64)}#0`;

function show() {
  api.get.mockResolvedValue({
    data: {
      available: true,
      providers: [
        {
          id: 'openrouter',
          connection: {
            provider: 'openrouter',
            keyHash: 'f'.repeat(64),
            connectedAt: '2026-12-18',
          },
        },
      ],
    },
  });
  api.post.mockReset();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ProposalChat
          scope={{ actionRef, credential: 'drep1me', network: 0 }}
          title="Infrastructure grant"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('shares conversation and unsent question between the collapsible panel and the full-width workspace', async () => {
  show();
  api.post.mockResolvedValueOnce({
    data: { answer: 'It funds infrastructure.' },
  });
  const toggle = screen.getByRole('button', {
    name: /Ask about this proposal/,
  });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  const question = await screen.findByRole('textbox', {
    name: 'Your question',
  });
  fireEvent.input(question, { target: { value: 'What does it fund?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
  expect(await screen.findByText('It funds infrastructure.')).toBeVisible();
  fireEvent.input(question, { target: { value: 'How much?' } });
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');

  fireEvent.click(screen.getByRole('button', { name: 'Open full-width chat' }));
  const dialog = await screen.findByRole('dialog', {
    name: 'Ask about this proposal',
  });
  expect(within(dialog).getByText('It funds infrastructure.')).toBeVisible();
  expect(within(dialog).getByRole('textbox')).toHaveValue('How much?');
  api.post.mockResolvedValueOnce({ data: { answer: 'One million ADA.' } });
  fireEvent.click(
    within(dialog).getByRole('button', { name: 'Send question' }),
  );
  expect(await within(dialog).findByText('One million ADA.')).toBeVisible();
  expect(api.post).toHaveBeenLastCalledWith(
    `/voting-center/actions/${encodeURIComponent(actionRef)}/rationale/chat`,
    {
      provider: 'openrouter',
      locale: 'en',
      role: 'drep',
      credential: 'drep1me',
      question: 'How much?',
      history: [
        { question: 'What does it fund?', answer: 'It funds infrastructure.' },
      ],
    },
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  fireEvent.click(toggle);
  expect(await screen.findByText('One million ADA.')).toBeVisible();
});

test('a failed question stays in the composer for retry', async () => {
  show();
  api.post.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(
    screen.getByRole('button', { name: /Ask about this proposal/ }),
  );
  const question = await screen.findByRole('textbox');
  fireEvent.input(question, { target: { value: 'Why is it needed?' } });
  const send = screen.getByRole('button', { name: 'Send question' });
  fireEvent.click(send);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not get an answer',
  );
  expect(question).toHaveValue('Why is it needed?');
  api.post.mockResolvedValueOnce({
    data: { answer: 'The proposal does not say.' },
  });
  fireEvent.click(send);
  expect(await screen.findByText('The proposal does not say.')).toBeVisible();
});
