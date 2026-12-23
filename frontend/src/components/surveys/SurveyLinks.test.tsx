import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import {
  checkSurveyAnchor,
  getActionSurveys,
  getActionAssignment,
  getLinkKit,
} from '@/services/requests/surveyLinks';
import { surveyListRow } from '@/services/requests/surveys.contract';
import { SurveyAnchorCheck } from './SurveyAnchorCheck';
import { SurveyLinkKit } from './SurveyLinkKit';
import route from '../../../cypress/fixtures/governance-action-route.json';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { SurveyLinkedActions } from './SurveyLinkedActions';
import { ActionSurveys } from './ActionSurveys';

vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionDetail: vi.fn(),
}));

vi.mock('@/services/requests/surveyLinks', async (original) => ({
  ...(await original<typeof import('@/services/requests/surveyLinks')>()),
  checkSurveyAnchor: vi.fn(),
  getLinkKit: vi.fn(),
  getActionSurveys: vi.fn(),
  getActionAssignment: vi.fn(),
}));

const tx = 'a'.repeat(64);
const action = 'b'.repeat(64);
const wrapper = (node: ReactNode) =>
  render(
    <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
      <QueryClientProvider client={new QueryClient()}>
        {node}
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

test('posts the anchor and optional action id, then shows all six checks and the service guidance', async () => {
  const pass = { status: 'pass' } as const;
  vi.mocked(checkSurveyAnchor).mockResolvedValueOnce({
    hash: pass,
    context: {
      status: 'fail',
      reason: 'invalid_context',
      message: 'Restore the full CIP-179 context.',
    },
    kind: pass,
    survey: pass,
    surveyIndex: pass,
    endEpoch: {
      status: 'not_yet',
      message: 'Check the action after it is indexed.',
    },
  });
  wrapper(<SurveyAnchorCheck />);
  fireEvent.change(screen.getByLabelText('Anchor URL'), {
    target: { value: 'ipfs://anchor' },
  });
  fireEvent.change(screen.getByLabelText('Governance action ID (optional)'), {
    target: { value: `${action}#1` },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check anchor' }));
  expect(
    await screen.findByText('Restore the full CIP-179 context.'),
  ).toBeVisible();
  expect(screen.getAllByRole('listitem')).toHaveLength(6);
  expect(screen.getAllByText('Pass')).toHaveLength(4);
  expect(screen.getByText('Fail')).toBeVisible();
  expect(screen.getByText('Not yet')).toBeVisible();
  expect(
    screen.getByText('Check the action after it is indexed.'),
  ).toBeVisible();
  expect(checkSurveyAnchor).toHaveBeenCalledWith(
    { url: 'ipfs://anchor', actionId: `${action}#1` },
    expect.anything(),
  );
});

test('copies the exact displayed body and whole wrapped context separately', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const body = {
    kind: 'survey-link',
    specVersion: 5,
    surveyTxId: tx,
    surveyIndex: 2,
  } as const;
  const context = {
    CIP108: 'example',
    body: {
      '@context': { cip179: { '@context': { specVersion: 'CIP179:version' } } },
    },
  };
  vi.mocked(getLinkKit).mockResolvedValueOnce({
    '@context': context,
    body: { cip179: body },
    submitActionInEpoch: 612,
  });
  wrapper(<SurveyLinkKit reference={{ tx, index: 2 }} />);
  fireEvent.click(
    await screen.findByRole('button', {
      name: messages.surveyBuilder.copyBody,
    }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: messages.surveyBuilder.copyContext }),
  );
  await waitFor(() =>
    expect(writeText.mock.calls).toEqual([
      [JSON.stringify(body, null, 2)],
      [JSON.stringify({ '@context': context }, null, 2)],
    ]),
  );
  if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
});

test.each([
  'malformed_link',
  'unsupported_version',
  'survey_not_found',
  'survey_invalid',
  'end_epoch_mismatch',
] as const)(
  'shows two valid links and localizes the %s reason',
  async (reason) => {
    const base = {
      tx_hash: tx,
      spec_version: 5,
      valid: true,
      end_epoch: 617,
      eligible_roles: [0],
      submission_mode: 0,
      question_count: 2,
    };
    const location = { tx_hash: action, index: 1 };
    vi.mocked(getActionSurveys).mockResolvedValueOnce(
      [
        {
          ...base,
          title: 'First survey',
          survey_index: 0,
          linked_actions: [{ ...location, valid: true }],
        },
        {
          ...base,
          title: 'Second survey',
          survey_index: 1,
          linked_actions: [{ ...location, valid: true }],
        },
        {
          ...base,
          title: 'Failed survey',
          survey_index: 2,
          linked_actions: [
            { ...location, valid: false, invalid_reason: reason },
          ],
        },
      ].map((row) => surveyListRow.parse(row)),
    );
    const platform = { txHash: 'c'.repeat(64), index: 0, source: 'platform' };
    vi.mocked(getActionAssignment).mockResolvedValueOnce({
      action: `${action}#1`,
      drep: { txHash: tx, index: 1 },
      stakeholder: platform,
      spo: null,
      committee: null,
    });
    wrapper(
      <ActionSurveys
        action={`${action}#1`}
        title="Fund the treasury"
        voting
        expiry={618}
      />,
    );
    const selected = await screen.findByText('Used by the Voting Center');
    expect(selected.closest('li')).toHaveTextContent('Second survey');
    expect(screen.getByRole('link', { name: 'First survey' })).toBeVisible();
    expect(screen.getAllByText('2 questions')).toHaveLength(2);
    const failure = messages.surveyLinks.reasons[reason]
      .replace('{survey}', 'Failed survey')
      .replace('{surveyEpoch}', '617')
      .replace('{actionEpoch}', '618');
    expect(screen.getByText(failure)).toBeVisible();
    // A survey linked for DReps only leaves stakeholders on our own poll.
    expect(
      screen.getByRole('link', {
        name: 'Stakeholders view on gov action [Fund the treasury]',
      }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining(
        `/cardano-governance-surveys/${platform.txHash}/0`,
      ),
    );
  },
);

test.each([false, null])(
  'skips detail requests when survey eligibility is %s',
  (canAnswer) => {
    vi.mocked(getGovernanceActionDetail).mockClear();
    wrapper(
      <SurveyLinkedActions
        canAnswer={canAnswer}
        links={[{ tx_hash: action, index: 1, valid: true }]}
      />,
    );
    expect(screen.getByRole('link')).toBeVisible();
    expect(
      screen.getByText(
        canAnswer === null
          ? messages.surveyLinks.bindingUnknown
          : messages.surveyLinks.bindingClosed,
      ),
    ).toBeVisible();
    expect(getGovernanceActionDetail).not.toHaveBeenCalled();
  },
);

test('linked action entries report the lifecycle individually and skip failed links', async () => {
  const record = governanceActionDetailRecord.parse(route.record);
  vi.mocked(getGovernanceActionDetail).mockImplementation(async (id) => ({
    kind: 'ok',
    data: {
      ...record,
      id,
      status:
        id === canonicalGovernanceActionId(`${action}#1`)
          ? 'voting'
          : 'ratified',
    },
  }));
  wrapper(
    <SurveyLinkedActions
      canAnswer
      links={[
        { tx_hash: action, index: 1, valid: true },
        { tx_hash: action, index: 2, valid: true },
        { tx_hash: action, index: 3, valid: false },
      ]}
    />,
  );
  expect(
    await screen.findByText(
      'Votes on this action can carry an answer until it closes.',
    ),
  ).toBeVisible();
  expect(
    await screen.findByText(
      'Votes on this action can no longer carry an answer.',
    ),
  ).toBeVisible();
  expect(screen.getAllByRole('link')).toHaveLength(2);
});
