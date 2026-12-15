import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getSurveyTally } from '@/services/requests/getSurveyTally';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { SurveyPage } from './SurveyPage';
import { surveyDetail } from '@/services/requests/surveyDetail';
import messages from '../../../messages/en.json';
import { definitionReasons } from './surveyPresentation';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const session = vi.hoisted(() => ({ credential: 'fixture-key' }));
vi.mock('@/components/votingCenter/useVotingCenter', async (original) => ({
  ...(await original<
    typeof import('@/components/votingCenter/useVotingCenter')
  >()),
  useGovernanceSession: () => ({
    data: {
      role: 'stakeholder',
      credential: session.credential,
      expiresAt: '2027-01-01',
    },
  }),
}));
vi.mock('@/auth/governanceSession', async (original) => ({
  ...(await original<typeof import('@/auth/governanceSession')>()),
  getVerifiedRoles: vi.fn(async () => []),
}));

vi.mock('@/services/requests/getSurveyTally', async (original) => ({
  ...(await original<typeof import('@/services/requests/getSurveyTally')>()),
  getSurveyTally: vi.fn(),
}));

const hash = 'a'.repeat(64);
const fixture = {
  tx_hash: hash,
  survey_index: 0,
  spec_version: 5,
  valid: true,
  status: 'open',
  eligible_roles: [3],
  end_epoch: 614,
  closes_at: null,
  submission_mode: 0,
  content_anchor: null,
  cancellation: null,
  owner: { kind: 0, hash: 'b'.repeat(56) },
  source: 'cip179',
  linked_actions: [],
  title: 'Survey fixture',
  payload_cbor: 'deadbeef',
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      required: true,
      prompt: '**Text** <a> https://example.com',
      options: ['First'],
      option_count: 1,
    },
  ],
};

function show(
  overrides = {},
  presentation: 'unavailable' | 'mismatch' | 'verified' = 'unavailable',
) {
  const survey = surveyDetail.parse({ ...fixture, ...overrides });
  return render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <SurveyPage
          result={{
            kind: 'ok',
            survey,
            epoch: 613,
            presentation:
              presentation === 'verified'
                ? {
                    status: presentation,
                    document: {
                      title: 'Verified title',
                      questions: [
                        {
                          prompt: 'Verified prompt',
                          options: ['Verified option'],
                        },
                      ],
                    },
                  }
                : { status: presentation },
          }}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

test('shows numbered read-only questions and does not interpret survey text as markup or links', () => {
  show();
  expect(
    screen
      .getByRole('heading', { name: '1. **Text** <a> https://example.com' })
      .closest('a'),
  ).toBeNull();
  expect(screen.getByText('Required')).toBeVisible();
  expect(screen.getByText('Your role: Stakeholder')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Answer this survey' }),
  ).toBeVisible();
});

test.each(['unavailable', 'mismatch', 'verified'] as const)(
  'presents external content: %s',
  (status) => {
    show(
      { content_anchor: { url: 'https://example.com/survey', hash } },
      status,
    );
    expect(
      screen.getByText(
        status === 'verified' ? '1. Verified prompt' : 'Question 1',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(status === 'verified' ? 'Verified option' : 'Option 1'),
    ).toBeVisible();
  },
);

test('unsupported versions show CBOR but no question interpretation', () => {
  show({
    spec_version: 6,
    status: 'unsupported',
    raw_payload: { payload_cbor: 'ca11' },
  });
  expect(
    screen.queryByRole('tab', { name: 'Questions' }),
  ).not.toBeInTheDocument();
  expect(screen.getByText('ca11')).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Answer this survey' }),
  ).not.toBeInTheDocument();
});

test.each([
  [
    { status: 'sealed', submission_mode: 1, drand_round: 40000000 },
    'Sealed',
    true,
  ],
  [{ status: 'closed', final: true }, 'Closed at the end of epoch 614.', false],
  [
    { status: 'closed', final: false },
    'Closed. Results are being checked: roles are re-verified at the end of epoch 614.',
    false,
  ],
  [
    { status: 'cancelled', cancellation: { tx_hash: hash, slot: 900 } },
    'None of its answers are counted.',
    false,
  ],
  [
    { status: 'invalid', valid: false, invalid_reason: 'owner_not_proven' },
    'The transaction was not signed by the owner it names.',
    false,
  ],
] as const)(
  'renders %j without offering answers in terminal states',
  (overrides, text, canAnswer) => {
    show(overrides);
    expect(
      screen
        .getAllByText((value) => value.includes(text))
        .some((node) => !node.closest('[hidden]')),
    ).toBe(true);
    expect(
      Boolean(screen.queryByRole('button', { name: 'Answer this survey' })),
    ).toBe(canAnswer);
  },
);

test('every pinned gateway definition reason has English copy', () => {
  const known = messages.surveyDetail.reason;
  expect(
    Object.keys(known)
      .filter((key) => key !== 'unknown')
      .sort(),
  ).toEqual([...definitionReasons].sort());
  for (const reason of definitionReasons)
    expect(known[reason].length).toBeGreaterThan(0);
});

test('gateway failure has no cached title or question tabs', () => {
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SurveyPage result={{ kind: 'unavailable' }} />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('heading', { name: 'Survey unavailable' }),
  ).toBeVisible();
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  expect(screen.queryByText('Survey fixture')).not.toBeInTheDocument();
});

test('count ratings use the same zero-based bounds as the gateway', () => {
  show({
    questions: [
      {
        ...fixture.questions[0],
        type_tag: 6,
        spec: { scale: { kind: 'count', count: 5 }, requireAll: true },
      },
    ],
  });
  expect(
    screen.getByText('Rate each option from 0 to 4 Rate every option.'),
  ).toBeVisible();
});

test.each(['invalid', 'unsupported'])(
  'does not reopen a survey marked %s by the gateway',
  (status) => {
    show({ status });
    expect(
      screen.queryByRole('button', { name: 'Answer this survey' }),
    ).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Questions' })).toBeNull();
  },
);

test('Definition shows the CIP registry identifier and gateway fields', () => {
  show({ slot: 98765, owner_proven: true });
  fireEvent.click(screen.getByRole('tab', { name: 'Definition' }));
  expect(screen.getByText(/"slot": 98765/)).toHaveTextContent(
    '"owner_proven": true',
  );
  expect(
    screen.getByText('urn:cardano:poll-method:single-choice:v2'),
  ).toBeVisible();
});

test('loads the tally only on Results and uses verified presentation labels', async () => {
  const read = vi
    .mocked(getSurveyTally)
    .mockReset()
    .mockResolvedValue({
      epoch: 613,
      data: {
        phase: 'provisional',
        answers_received: 1,
        answers_counted: 1,
        exclusion_counts: {},
        roles: [
          {
            role: 3,
            answered: 1,
            sealed_answers_received: 0,
            questions: [
              {
                question_index: 0,
                type_tag: 1,
                answered: 1,
                abstain: 0,
                figures: { option_counts: { 0: 1 } },
              },
            ],
          },
        ],
      },
    });
  show(
    { content_anchor: { url: 'https://example.com/survey', hash } },
    'verified',
  );
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'Results' }));
  expect(await screen.findByText('1 · 100%')).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Verified prompt' }),
  ).toBeVisible();
  expect(read).toHaveBeenCalledTimes(1);
});

test('does not resurrect a review after switching credentials and back', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByText('Your answers are ready for review')).toBeVisible();
  session.credential = 'other-key';
  fireEvent.click(screen.getByRole('tab', { name: 'Definition' }));
  session.credential = 'fixture-key';
  fireEvent.click(screen.getByRole('tab', { name: 'Questions' }));
  expect(screen.queryByText('Your answers are ready for review')).toBeNull();
});

test('opens the form for an eligible session and preserves answers across review and tabs', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  const radio = screen.getByRole('radio', { name: 'First' });
  fireEvent.click(radio);
  expect(radio).toBeChecked();
  fireEvent.click(screen.getByRole('tab', { name: 'Definition' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Questions' }));
  expect(screen.getByRole('radio', { name: 'First' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByText('Your answers are ready for review')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit answers' }));
  expect(screen.getByRole('radio', { name: 'First' })).toBeChecked();
});

test('reviews public answer labels, skipped questions, identity and rationale without sending', () => {
  show({
    questions: [
      fixture.questions[0],
      {
        ...fixture.questions[0],
        question_index: 1,
        prompt: 'Optional question',
        required: false,
      },
    ],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getAllByRole('radio', { name: 'First' })[0]);
  fireEvent.click(screen.getByRole('checkbox', { name: /skip/i }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Add a rationale' }));
  fireEvent.input(screen.getByRole('textbox', { name: 'Rationale' }), {
    target: { value: 'My public rationale' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  const review = within(
    screen.getByRole('dialog', { name: 'Your answers are ready for review' }),
  );
  expect(review.getByText('First')).toBeVisible();
  expect(
    review.getByRole('heading', { name: '2. Optional question' }),
  ).toBeVisible();
  expect(review.getByText('Skipped')).toBeVisible();
  expect(review.getByText('fixture-key')).toBeVisible();
  expect(review.getByText('My public rationale')).toBeVisible();
  expect(review.getByText(/recorded on Cardano for good/)).toBeVisible();
  expect(review.getByText(/Nothing has been sent/)).toBeVisible();
  expect(
    review.queryByRole('button', { name: /sign and submit/i }),
  ).not.toBeInTheDocument();
});

test('does not promise secrecy for an already public beacon', () => {
  show({
    submission_mode: 1,
    status: 'sealed',
    drand_chain_hash:
      '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
    drand_round: 1,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  const review = within(screen.getByRole('dialog'));
  expect(review.getByText(/cannot be verified/)).toBeVisible();
  expect(review.queryByText(/locked until/)).not.toBeInTheDocument();
});

test('reviews the sealed reveal time and round without exposing a rationale field', () => {
  show({
    submission_mode: 1,
    status: 'sealed',
    drand_chain_hash:
      '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
    drand_round: 129985012,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  expect(
    screen.queryByRole('checkbox', { name: 'Add a rationale' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  const review = within(screen.getByRole('dialog'));
  expect(review.getByText(/Drand round 129,985,012/)).toBeVisible();
  expect(
    review.queryByText(/recorded on Cardano for good/),
  ).not.toBeInTheDocument();
});
