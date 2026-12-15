import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { SurveyResponses } from './SurveyResponses';
import {
  getSurveyResponses,
  responseStatuses,
} from '@/services/requests/getSurveyResponses';

vi.mock('@/services/requests/getSurveyResponses', async (original) => ({
  ...(await original<
    typeof import('@/services/requests/getSurveyResponses')
  >()),
  getSurveyResponses: vi.fn(),
}));

const survey = { tx_hash: 'a'.repeat(64), survey_index: 2 };
const reasons = [
  {
    reason: 'no_proof',
    text: 'Signer is not the answering credential',
    count: 1,
  },
];
const secretCredential = 'd'.repeat(56);

test('renders the five statuses and reason totals, keeping unreadable rows outside the table', async () => {
  const read = vi.mocked(getSurveyResponses);
  read
    .mockResolvedValueOnce({
      next_cursor: '0:second',
      reasons,
      unreadable: [
        {
          tx_hash: 'c'.repeat(64),
          tx_index: 8,
          response_index: 0,
          slot: 900,
          reason_text: 'Unsupported version',
        },
      ],
      data: responseStatuses.map((status, tx_index) => ({
        tx_hash: null,
        tx_index,
        response_index: 0,
        slot: 899,
        epoch: 10,
        status,
        role: 0,
        credential: { kind: 0 as const, hash: secretCredential },
        credential_name: 'Example DRep',
        reason_text: status === 'notCounted' ? reasons[0].text : null,
        answers: status === 'counted' ? [{ question: 0, text: 'Yes' }] : null,
        rationale: null,
      })),
    })
    .mockResolvedValueOnce({
      next_cursor: null,
      reasons,
      unreadable: [],
      data: [],
    });
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>
        <SurveyResponses survey={survey} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  const table = await screen.findByRole('table', { name: 'Survey responses' });
  for (const status of Object.values(messages.surveyResponses.statuses))
    expect(within(table).getByText(status)).toBeInTheDocument();
  expect(within(table).getByText('Q1: Yes')).toBeInTheDocument();
  expect(
    screen.getByText('Signer is not the answering credential: 1'),
  ).toBeInTheDocument();
  expect(
    within(table).queryByText(/Unsupported version/),
  ).not.toBeInTheDocument();
  expect(screen.getByText(/Unsupported version/)).not.toHaveTextContent(
    secretCredential,
  );
  expect(
    screen.getByRole('link', { name: /Download responses CSV/i }),
  ).toHaveAttribute('href', expect.stringContaining('/responses.csv'));
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  expect(
    await screen.findByText('No responses on this page match these filters.'),
  ).toBeInTheDocument();
  expect(read).toHaveBeenLastCalledWith(
    survey.tx_hash,
    2,
    { after: '0:second' },
    expect.any(AbortSignal),
  );
});
