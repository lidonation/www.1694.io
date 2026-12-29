import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getSurveyTally } from '@/services/requests/getSurveyTally';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { signVotingFees } from '@/lib/cardano/votingCenterFees';
import {
  findReceipt,
  saveReceipt,
  updateTransaction,
  type TransactionSubject,
} from '@/lib/transactions/receipts';
import { getSurveyResponses } from '@/services/requests/getSurveyResponses';
import { CONFIGURED_NETWORK_ID } from '@/constants/urls';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { SurveyPage, splitDescription } from './SurveyPage';
import { surveyDetail } from '@/services/requests/surveyDetail';
import messages from '../../../messages/en.json';
import { definitionReasons } from './surveyPresentation';
import {
  drepKeyHashToBech32,
  ed25519KeyHash,
  rewardAddressFromKeyHash,
} from '@/lib/cardano/address';
import {
  buildSurveyAnswer,
  cancelSurvey,
} from '@/services/requests/surveyBuilder';

const { refresh, push } = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
}));
const connections = vi.hoisted(() => ({ role: vi.fn(), site: vi.fn() }));
vi.mock('@/context/authContext', async (original) => ({
  ...(await original<typeof import('@/context/authContext')>()),
  useAuth: () => ({ walletApi: connections.site() }),
}));
const session = vi.hoisted(() => ({
  credential: 'fixture-key',
  read: vi.fn<() => { data?: { role: string; credential?: string } }>(() => ({
    data: {
      role: 'stakeholder',
      credential: session.credential,
      expiresAt: '2027-01-01',
    },
  })),
}));
vi.mock('@/services/requests/surveyBuilder', () => ({
  cancelSurvey: vi.fn(),
  buildSurveyAnswer: vi.fn(),
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK_ID: 1,
}));

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh, push }),
  useParams: () => ({ locale: 'en' }),
}));

vi.mock('@/components/votingCenter/useVotingCenter', async (original) => ({
  ...(await original<
    typeof import('@/components/votingCenter/useVotingCenter')
  >()),
  useGovernanceSession: session.read,
}));
vi.mock('@/auth/governanceSession', async (original) => ({
  ...(await original<typeof import('@/auth/governanceSession')>()),
  getVerifiedRoles: vi.fn(async () => []),
  getRoleWallet: connections.role,
}));

vi.mock('@/services/requests/getSurveyTally', async (original) => ({
  ...(await original<typeof import('@/services/requests/getSurveyTally')>()),
  getSurveyTally: vi.fn(),
}));

vi.mock('@/lib/cardano/votingCenterFees', async (original) => ({
  ...(await original<typeof import('@/lib/cardano/votingCenterFees')>()),
  signVotingFees: vi.fn(),
}));
vi.mock('@/services/requests/getSurveyResponses', async (original) => ({
  ...(await original<
    typeof import('@/services/requests/getSurveyResponses')
  >()),
  getSurveyResponses: vi.fn(),
}));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  session.read.mockReset();
  connections.role.mockReset();
  connections.site.mockReset();
});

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
  owner: { kind: 0 as const, hash: 'b'.repeat(56) },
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

function page(
  overrides = {},
  presentation: 'unavailable' | 'mismatch' | 'verified' = 'unavailable',
  epoch = 613,
) {
  const survey = surveyDetail.parse({ ...fixture, ...overrides });
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <QueryClientProvider client={new QueryClient()}>
        <SurveyPage
          result={{
            kind: 'ok',
            survey,
            epoch,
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
    </NextIntlClientProvider>
  );
}

const show = (...args: Parameters<typeof page>) => render(page(...args));
const openRecord = () =>
  fireEvent.click(screen.getByRole('heading', { name: 'On-chain record' }));

test.each([
  ['owner', fixture.owner.hash, 614, true, undefined],
  [
    'closed',
    fixture.owner.hash,
    615,
    false,
    'A survey can be cancelled only before it closes.',
  ],
  [
    'another key',
    'c'.repeat(56),
    613,
    false,
    'Only the owner’s key can cancel this survey.',
  ],
  ['signed out', undefined, 613, false, undefined],
] as const)(
  'shows cancellation availability for %s',
  (_, key, epoch, allowed, reason) => {
    session.read.mockReturnValueOnce({
      data: key
        ? {
            role: 'stakeholder',
            credential: rewardAddressFromKeyHash(1, key).bech32,
          }
        : undefined,
    });
    show({}, 'unavailable', epoch);
    expect(
      Boolean(screen.queryByRole('button', { name: 'Cancel survey' })),
    ).toBe(allowed);
    if (reason) {
      openRecord();
      expect(screen.getByText(reason)).toBeVisible();
    }
  },
);

test('names the count, key, and payer; keeping the survey makes no request', () => {
  session.read.mockReturnValueOnce({
    data: {
      role: 'stakeholder',
      credential: rewardAddressFromKeyHash(1, fixture.owner.hash).bech32,
    },
  });
  show({ answers_received: 1234 });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel survey' }));
  expect(
    screen.getByRole('dialog', { name: 'Cancel this survey?' }),
  ).toBeVisible();
  expect(
    screen.getByText(/none of its 1,234 answers are counted/),
  ).toBeVisible();
  expect(screen.getByText(/not sponsored/)).toBeVisible();
  expect(screen.getByText(/Owner key:/)).toHaveTextContent(fixture.owner.hash);
  fireEvent.click(screen.getByRole('button', { name: 'Keep the survey' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(cancelSurvey).not.toHaveBeenCalled();
});

const cancelHash = 'd'.repeat(64);
const walletDraft = {
  signing: 'wallet',
  txHash: cancelHash,
  unsignedTx: 'aa',
  feeLovelace: '190000',
  mode: 'self-pay',
} as const;

async function confirmWithWallet() {
  session.read.mockReturnValue({
    data: {
      role: 'stakeholder',
      credential: rewardAddressFromKeyHash(1, fixture.owner.hash).bech32,
    },
  });
  const wallet = {
    getNetworkId: async () => CONFIGURED_NETWORK_ID,
    getUtxos: async () => ['funding-cbor'],
    getChangeAddress: async () => 'change-address',
  };
  vi.stubGlobal('cardano', {
    fixture: { name: 'Test wallet', enable: async () => wallet },
  });
  show({ answers_received: 2 });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel survey' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Test wallet' }));
  const confirm = dialog.getByRole('button', { name: 'Cancel survey' });
  await waitFor(() => expect(confirm).toBeEnabled());
  expect(cancelSurvey).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  return wallet;
}

const cancellation: TransactionSubject = {
  kind: 'cancellation',
  survey: { tx: hash, index: 0, title: 'Survey fixture' },
};
const page1 = `/en/transactions/${cancelHash}`;

test('submits self-pay once and opens the confirmation page', async () => {
  vi.mocked(cancelSurvey).mockResolvedValueOnce(walletDraft);
  vi.mocked(signVotingFees).mockResolvedValueOnce({
    status: 'pending',
    hash: cancelHash,
  });
  const wallet = await confirmWithWallet();
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(push.mock.calls[0][0]).toBe(page1);
  expect(findReceipt(cancelHash)).toMatchObject({
    fees: true,
    subject: cancellation,
  });
  expect(cancelSurvey).toHaveBeenCalledExactlyOnceWith(hash, 0, {
    mode: 'self-pay',
    wallet: { changeAddress: 'change-address', utxos: ['funding-cbor'] },
  });
  expect(signVotingFees).toHaveBeenCalledExactlyOnceWith(wallet, walletDraft);
  // Coming back does not offer a second cancellation while the first is out.
  expect(screen.queryByRole('button', { name: 'Cancel survey' })).toBeNull();
  expect(
    screen.getByRole('link', { name: 'Open confirmation page' }),
  ).toHaveAttribute('href', page1);
});

test('a declined cancellation stays on the survey', async () => {
  vi.mocked(cancelSurvey).mockResolvedValueOnce(walletDraft);
  vi.mocked(signVotingFees).mockResolvedValueOnce({ status: 'declined' });
  await confirmWithWallet();
  expect(await screen.findByText(/Signature declined/)).toBeVisible();
  expect(push).not.toHaveBeenCalled();
  expect(findReceipt(cancelHash)).toBeUndefined();
});

test('a landed cancellation waits for the gateway to mark the survey', () => {
  saveReceipt({
    fees: true,
    transactions: [{ hash: cancelHash }],
    subject: cancellation,
  });
  updateTransaction(cancelHash, { handled: 'landed' });
  session.read.mockReturnValue({
    data: {
      role: 'stakeholder',
      credential: rewardAddressFromKeyHash(1, fixture.owner.hash).bech32,
    },
  });
  show();
  expect(screen.getByText('Cancellation transaction confirmed')).toBeVisible();
  expect(refresh).toHaveBeenCalled();
  expect(
    screen.queryByText('Cancelled', { exact: true }),
  ).not.toBeInTheDocument();
});

test('does not request a signature after leaving during preparation', async () => {
  const draft = Promise.withResolvers<typeof walletDraft>();
  vi.mocked(cancelSurvey).mockReturnValueOnce(draft.promise);
  await confirmWithWallet();
  await waitFor(() => expect(cancelSurvey).toHaveBeenCalledOnce());
  cleanup();
  draft.resolve(walletDraft);
  await draft.promise;
  expect(signVotingFees).not.toHaveBeenCalled();
});

test('allows a new fee wallet after abandoning a failed attempt', async () => {
  vi.mocked(cancelSurvey).mockRejectedValueOnce(new Error('funding'));
  await confirmWithWallet();
  await screen.findByText(/Could not prepare the cancellation/);
  fireEvent.click(screen.getByRole('button', { name: 'Keep the survey' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel survey' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Test wallet' })).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Cancel survey' })).toBeDisabled();
});

test('handles a survey closing during review without requesting a signature', async () => {
  vi.mocked(cancelSurvey).mockRejectedValueOnce({
    response: { data: { code: 'survey_closed' } },
  });
  await confirmWithWallet();
  expect(
    await screen.findByText('A survey can be cancelled only before it closes.'),
  ).toBeVisible();
  expect(signVotingFees).not.toHaveBeenCalled();
});

test('gateway cancellation keeps the response visible without counting it', async () => {
  vi.mocked(getSurveyResponses).mockResolvedValueOnce({
    data: [
      {
        tx_hash: hash,
        response_index: 0,
        tx_index: 0,
        slot: 1,
        epoch: 613,
        status: 'counted',
        reason_text: null,
        role: 3,
        credential: fixture.owner,
        rationale: null,
        answers: null,
      },
    ],
    unreadable: [],
    next_cursor: null,
    reasons: [],
  });
  show({ cancellation: { tx_hash: cancelHash, slot: 100 }, status: 'open' });
  expect(screen.getByText(/Cancelled by its owner on/)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Cancel survey' }),
  ).not.toBeInTheDocument();
  expect(
    await within(
      await screen.findByRole('list', { name: 'Survey responses' }),
    ).findByText('Not counted: survey cancelled'),
  ).toBeVisible();
});

test('keeps the instructions and access visible, with no tab to open first', () => {
  const instructions = 'Answer only one question. '.repeat(15).trim();
  show({
    eligible_roles: [0],
    description: `Survey overview. ${instructions}`,
  });
  expect(screen.getByText(`Survey overview. ${instructions}`)).toBeVisible();
  expect(screen.getByText('View only')).toBeVisible();
  expect(screen.getByText('End of epoch 614')).toBeVisible();
  openRecord();
  expect(screen.getByText('Copy survey reference')).toBeVisible();
  expect(screen.queryByText('Read more')).toBeNull();
});

test('tells signed-out visitors to sign in instead of showing view only', () => {
  session.read.mockReturnValue({});
  show({ eligible_roles: [0] });
  expect(screen.getByText('Sign in to respond')).toBeVisible();
  expect(screen.queryByText('View only')).toBeNull();
});

test.each([
  ['short text stays whole', '  Short survey.  ', 'Short survey.', undefined],
  [
    'a leading blank line never becomes an empty intro',
    `\n\nHeading line\n${'Body sentence here. '.repeat(45)}`,
    'Heading line',
    'Body sentence here. '.repeat(45).trim(),
  ],
  [
    'a single long sentence stays whole',
    `${'word '.repeat(200)}end.`,
    `${'word '.repeat(200)}end.`,
    undefined,
  ],
])('splitDescription: %s', (_, input, intro, more) => {
  expect(splitDescription(input)).toEqual(
    more === undefined ? { intro } : { intro, more },
  );
});

test('shows results, responses and the on-chain record on one page', () => {
  show();
  expect(
    screen.queryByRole('tablist', { name: 'Survey sections' }),
  ).not.toBeInTheDocument();
  const [answered, record] = ['Who answered', 'On-chain record'].map((name) =>
    screen.getByRole('heading', { level: 2, name }),
  );
  expect(
    answered.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  // Reference material waits, one line each, below what people answered.
  const cbor = screen.getByText('deadbeef');
  expect(cbor).not.toBeVisible();
  openRecord();
  expect(screen.getByText('Raw CBOR')).toBeVisible();
});

test('shows numbered read-only questions and does not interpret survey text as markup or links', () => {
  show();
  expect(
    screen
      .getByRole('heading', { name: '1. **Text** <a> https://example.com' })
      .closest('a'),
  ).toBeNull();
  expect(screen.getByText('Required')).toBeVisible();
  expect(screen.getByText('Your role: Cardanizen / Stakeholder')).toBeVisible();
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
  fireEvent.click(screen.getByText('Raw CBOR'));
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
  expect(screen.getByText(/"slot": 98765/)).toHaveTextContent(
    '"owner_proven": true',
  );
  openRecord();
  fireEvent.click(screen.getByText('Question methods'));
  expect(
    screen.getByText('urn:cardano:poll-method:single-choice:v2'),
  ).toBeVisible();
});

test('loads the tally once and uses verified presentation labels', async () => {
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
  expect(
    await screen.findByText('One answer counted: “Verified option”.'),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Verified prompt' }),
  ).toBeVisible();
  expect(read).toHaveBeenCalledTimes(1);
});

test('does not resurrect a review after switching credentials and back', () => {
  const { rerender } = show();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByText('Your answers are ready for review')).toBeVisible();
  session.credential = 'other-key';
  rerender(page());
  session.credential = 'fixture-key';
  rerender(page());
  expect(screen.queryByText('Your answers are ready for review')).toBeNull();
});

test('opens the form for an eligible session and preserves answers across review', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  const radio = screen.getByRole('radio', { name: 'First' });
  fireEvent.click(radio);
  expect(radio).toBeChecked();
  expect(screen.getByRole('radio', { name: 'First' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(screen.getByText('Your answers are ready for review')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Edit answers' }));
  expect(screen.getByRole('radio', { name: 'First' })).toBeChecked();
});

test('answering replaces nothing: the form opens above the results at the old page width', async () => {
  show();
  const page = screen
    .getByRole('heading', { name: 'Who answered' })
    .closest('[class*="max-w-6xl"]')!;
  expect(page.querySelector('[data-survey-editing]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  const editing = page.querySelector('[data-survey-editing]');
  expect(editing).toContainElement(
    screen.getByRole('radio', { name: 'First' }),
  );
  await waitFor(() =>
    expect(screen.getByRole('heading', { name: 'Questions' })).toHaveFocus(),
  );
  expect(screen.getByRole('heading', { name: 'Who answered' })).toBeVisible();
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
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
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
  expect(
    review.getByText(/connect a compatible browser wallet/i),
  ).toBeVisible();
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

function advanceReview(sponsored = false, donate = false) {
  const dialog = within(screen.getByRole('dialog'));
  const click = (name: string) =>
    fireEvent.click(dialog.getByRole('button', { name }));
  click('First');
  expect(dialog.getByRole('button', { name: /Your answers/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(
    dialog.getByRole('button', { name: 'Transaction fee' }),
  ).toHaveAttribute('aria-expanded', 'true');
  click(sponsored ? '1694.io pays the fee' : 'I’ll pay the fee');
  click(donate ? '₳\u00a02' : 'No donation');
  expect(
    dialog.getByRole('button', { name: 'Signing wallet' }),
  ).toHaveAttribute('aria-expanded', 'true');
}

test.each([
  { fee: 'self-pay', donate: false, wallet: true },
  { fee: 'sponsored', donate: false, wallet: false },
  { fee: 'sponsored', donate: true, wallet: true },
] as const)(
  'lets a DRep sign with Cardano Signer, cardano-cli or a file ($fee, donation: $donate)',
  async ({ fee, donate, wallet: needsWallet }) => {
    session.read.mockReturnValue({
      data: {
        role: 'drep',
        credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
      },
    });
    const enable = vi.fn(async () => wallet);
    const wallet = {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getExtensions: async () => [],
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
    };
    vi.stubGlobal('cardano', {
      fixture: { name: 'Test wallet', enable },
    });
    vi.mocked(buildSurveyAnswer).mockResolvedValueOnce({
      ...walletDraft,
      mode: fee,
      signing: 'offline',
      batchId: '5f0b7a52-6f1e-4f43-9d4c-0c7cbd1c2f10',
    } as never);
    show({ eligible_roles: [0] });
    fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    advanceReview(fee === 'sponsored', donate);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Cardano Signer, cardano-cli or a file',
      }),
    );
    if (needsWallet) {
      expect(screen.getByText(/Choose the wallet that pays/)).toBeVisible();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Use Test wallet' }),
      );
    } else {
      expect(
        screen.queryByRole('button', { name: 'Use Test wallet' }),
      ).not.toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: 'Prepare for signing' }),
      );
    }
    expect(
      await screen.findByRole('heading', { name: 'Sign your survey answer' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Sign your votes' }),
    ).not.toBeInTheDocument();
    expect(buildSurveyAnswer).toHaveBeenCalledWith(
      hash,
      0,
      expect.anything(),
      expect.objectContaining({ mode: fee }),
      'offline',
    );
    if (needsWallet) expect(enable).toHaveBeenCalledWith(undefined);
    else expect(enable).not.toHaveBeenCalled();
    expect(signVotingFees).not.toHaveBeenCalled();
  },
);

test('lets an offline DRep pay the fee from an address signed with Cardano Signer, without a wallet', async () => {
  session.read.mockReturnValue({
    data: {
      role: 'drep',
      credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
    },
  });
  const enable = vi.fn();
  vi.stubGlobal('cardano', { fixture: { name: 'Test wallet', enable } });
  vi.mocked(buildSurveyAnswer).mockResolvedValueOnce({
    ...walletDraft,
    mode: 'self-pay',
    signing: 'offline',
    batchId: '5f0b7a52-6f1e-4f43-9d4c-0c7cbd1c2f10',
  } as never);
  show({ eligible_roles: [0] });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  advanceReview(false, true);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Cardano Signer, cardano-cli or a file',
    }),
  );
  fireEvent.click(screen.getByText('Pay the fee with Cardano Signer instead'));
  const address =
    'addr_test1vz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzerspjrlsz';
  fireEvent.change(screen.getByLabelText('Payment address'), {
    target: { value: `  ${address} ` },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Prepare for signing' }));
  expect(
    await screen.findByRole('heading', { name: 'Sign your survey answer' }),
  ).toBeVisible();
  expect(buildSurveyAnswer).toHaveBeenCalledWith(
    hash,
    0,
    expect.anything(),
    { offlineAddress: address, donationLovelace: '2000000' },
    'offline',
  );
  expect(enable).not.toHaveBeenCalled();
});

test.each([
  ['pending', true],
  ['declined', false],
] as const)(
  'reviews the DRep fee, and only a sent answer opens its page (%s)',
  async (status, opens) => {
    session.read.mockReturnValue({
      data: {
        role: 'drep',
        credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
      },
    });
    const wallet = {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getExtensions: async () => [{ cip: 95 }],
      cip95: { getPubDRepKey: async () => 'ab'.repeat(32), signData: vi.fn() },
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
    };
    vi.stubGlobal('cardano', {
      fixture: { name: 'Test wallet', enable: async () => wallet },
    });
    vi.mocked(buildSurveyAnswer).mockResolvedValueOnce(walletDraft);
    vi.mocked(signVotingFees).mockResolvedValueOnce(
      status === 'pending' ? { status, hash: cancelHash } : { status },
    );
    show({ eligible_roles: [0] });
    fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    advanceReview();
    expect(buildSurveyAnswer).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use Test wallet' }),
    );
    expect(await screen.findByText(/Network fee/)).toBeVisible();
    expect(signVotingFees).not.toHaveBeenCalled();
    expect(buildSurveyAnswer).toHaveBeenCalledWith(
      hash,
      0,
      expect.objectContaining({
        answers: [[1, 0, 0]],
        identity: expect.objectContaining({ role: 'drep' }),
      }),
      expect.objectContaining({ mode: 'self-pay' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign and submit answer' }),
    );
    await waitFor(() => expect(signVotingFees).toHaveBeenCalledOnce());
    expect(signVotingFees).toHaveBeenCalledExactlyOnceWith(
      wallet,
      walletDraft,
      expect.any(Function),
    );
    if (!opens) {
      expect(
        await screen.findByRole('button', { name: 'Sign and submit answer' }),
      ).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
      expect(findReceipt(cancelHash)).toBeUndefined();
      return;
    }
    await waitFor(() => expect(push).toHaveBeenCalledOnce());
    // Nothing about the answer travels in the address.
    expect(push.mock.calls[0][0]).toBe(page1);
    expect(findReceipt(cancelHash)?.subject).toMatchObject({
      kind: 'poll',
      role: 'drep',
      answer: 'First',
      sealed: false,
    });
  },
);

test.each([false, true])(
  'a landed answer waits for the survey index (later page: %s)',
  async (laterPage) => {
    saveReceipt({
      fees: true,
      transactions: [{ hash: cancelHash }],
      subject: {
        kind: 'poll',
        survey: { tx: hash, index: 0, title: null },
        role: 'drep',
        credential: 'drep1x',
        answer: 'First',
        sealed: false,
      },
    });
    updateTransaction(cancelHash, { handled: 'landed' });
    vi.mocked(getSurveyResponses).mockResolvedValue({
      data: [],
      unreadable: [],
      next_cursor: laterPage ? '0:next' : null,
      reasons: [],
    });
    show({ eligible_roles: [0] });
    expect(
      await screen.findByText(/once the survey index updates/),
    ).toBeVisible();
    vi.mocked(getSurveyResponses).mockResolvedValueOnce({
      data: [
        {
          tx_hash: cancelHash,
          slot: 1,
          tx_index: 0,
          response_index: 0,
          status: 'counted',
          epoch: 613,
          role: 0,
          credential: null,
          rationale: null,
          answers: [{ question: 0, text: 'First' }],
          reason_text: null,
        },
      ],
      unreadable: [],
      next_cursor: null,
      reasons: [],
    });
    fireEvent.click(
      laterPage
        ? await screen.findByText('Next')
        : await screen.findByRole('button', { name: 'Check for your answer' }),
    );
    expect(
      await screen.findByText('Your answer is now listed in Responses.'),
    ).toBeVisible();
  },
);

test.each([false, true])(
  'prepares sponsorship with CIP-95 and only reads wallet inputs for a donation (%s)',
  async (donate) => {
    session.read.mockReturnValue({
      data: {
        role: 'drep',
        credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
      },
    });
    const wallet = {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getExtensions: async () => [{ cip: 95 }],
      cip95: { getPubDRepKey: async () => 'ab'.repeat(32), signData: vi.fn() },
      getUtxos: vi.fn(async () => ['funding-cbor']),
      getChangeAddress: vi.fn(async () => 'change-address'),
    };
    const enable = vi.fn(async () => wallet);
    vi.stubGlobal('cardano', { fixture: { name: 'Test wallet', enable } });
    const sponsored = { ...walletDraft, mode: 'sponsored' as const };
    vi.mocked(buildSurveyAnswer).mockResolvedValueOnce(sponsored);
    vi.mocked(signVotingFees).mockResolvedValueOnce({
      status: 'offer-self-pay',
      code: 'sponsorship_limit_reached',
    });
    show({ eligible_roles: [0] });
    fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    advanceReview(true, donate);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use Test wallet' }),
    );
    expect(
      await screen.findByText(/Network fee \(1694.io pays\)/),
    ).toBeVisible();
    expect(enable).toHaveBeenCalledWith({ extensions: [{ cip: 95 }] });
    expect(wallet.getUtxos).toHaveBeenCalledTimes(donate ? 1 : 0);
    expect(wallet.getChangeAddress).toHaveBeenCalledTimes(donate ? 1 : 0);
    expect(buildSurveyAnswer).toHaveBeenCalledExactlyOnceWith(
      hash,
      0,
      expect.anything(),
      {
        mode: 'sponsored',
        ...(donate
          ? {
              donationLovelace: '2000000',
              wallet: {
                changeAddress: 'change-address',
                utxos: ['funding-cbor'],
              },
            }
          : {}),
      },
    );
    expect(signVotingFees).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign and submit answer' }),
    );
    expect(
      await screen.findByText(/used your 10 sponsored transactions/),
    ).toBeVisible();
    expect(signVotingFees).toHaveBeenCalledExactlyOnceWith(
      wallet,
      sponsored,
      expect.any(Function),
    );
    expect(
      screen.getByRole('button', { name: 'I’ll pay the fee' }),
    ).toBeEnabled();
    expect(buildSurveyAnswer).toHaveBeenCalledTimes(1);
  },
);

test('rebuilds an edited answer and identifies the chosen same-name wallet before signing', async () => {
  session.read.mockReturnValue({
    data: {
      role: 'drep',
      credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
    },
  });
  const extension = {
    name: 'Test wallet',
    enable: async () => ({
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getExtensions: async () => [{ cip: 95 }],
      cip95: { getPubDRepKey: async () => 'ab'.repeat(32), signData: vi.fn() },
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
    }),
  };
  vi.stubGlobal('cardano', { alpha: extension, beta: extension });
  vi.mocked(buildSurveyAnswer)
    .mockResolvedValueOnce({ ...walletDraft, mode: 'sponsored' })
    .mockResolvedValueOnce(walletDraft);
  show({
    eligible_roles: [0],
    questions: [
      {
        ...fixture.questions[0],
        options: ['First', 'Second'],
        option_count: 2,
      },
    ],
  });
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }));
  click('Answer this survey');
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  click('Review');
  advanceReview(true, true);
  click('Use Test wallet (alpha)');
  await screen.findByText(/Network fee/);
  click(/Your answers/);
  expect(screen.queryByText('Sign and submit answer')).toBeNull();
  click('Second');
  click('I’ll pay the fee');
  click('No donation');
  click('Use Test wallet (beta)');
  await screen.findByText(/Network fee/);
  expect(buildSurveyAnswer).toHaveBeenLastCalledWith(
    hash,
    0,
    expect.objectContaining({ answers: [[1, 0, 1]] }),
    expect.objectContaining({ mode: 'self-pay' }),
  );
  expect(signVotingFees).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: /Signing wallet Test wallet \(beta\)/ }),
  ).toBeVisible();
});

test('allows a self-paying stakeholder to connect without CIP-95', async () => {
  const key = 'aa'.repeat(28);
  session.read.mockReturnValue({
    data: {
      role: 'stakeholder',
      credential: rewardAddressFromKeyHash(1, key).bech32,
    },
  });
  const enable = vi.fn(async (options?: unknown) => {
    if (options) throw new Error('Unsupported extension');
    return {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getRewardAddresses: async () => [`e1${key}`],
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
    };
  });
  vi.stubGlobal('cardano', { fixture: { name: 'Test wallet', enable } });
  vi.mocked(buildSurveyAnswer).mockResolvedValueOnce(walletDraft);
  show({ eligible_roles: [3] });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  advanceReview();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use Test wallet' }),
  );
  expect(await screen.findByText(/Network fee/)).toBeVisible();
});

test.each([
  ['wallet_funding_insufficient', /needs ADA held without tokens/],
  ['invalid_wallet_funding', /not confirmed yet/],
  ['chain_unavailable', /Could not prepare your answer.*chain_unavailable/],
])('explains why an answer could not be prepared: %s', async (code, copy) => {
  const key = 'aa'.repeat(28);
  session.read.mockReturnValue({
    data: {
      role: 'stakeholder',
      credential: rewardAddressFromKeyHash(1, key).bech32,
    },
  });
  vi.stubGlobal('cardano', {
    fixture: {
      name: 'Test wallet',
      enable: async () => ({
        getNetworkId: async () => CONFIGURED_NETWORK_ID,
        getRewardAddresses: async () => [`e1${key}`],
        getUtxos: async () => [],
        getChangeAddress: async () => 'change-address',
      }),
    },
  });
  vi.mocked(buildSurveyAnswer).mockRejectedValueOnce({
    response: { data: { code } },
  });
  show({ eligible_roles: [3] });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  advanceReview();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use Test wallet' }),
  );
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(copy);
});

test.each(['rejected', 'retry'] as const)(
  'allows the correct recovery after a %s response submission',
  async (status) => {
    const key = fixture.owner.hash;
    session.read.mockReturnValue({
      data: {
        role: 'stakeholder',
        credential: rewardAddressFromKeyHash(1, key).bech32,
      },
    });
    connections.role.mockReturnValue({
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getRewardAddresses: async () => [`e1${key}`],
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
    });
    vi.mocked(buildSurveyAnswer)
      .mockResolvedValueOnce(walletDraft)
      .mockResolvedValueOnce({ ...walletDraft, txHash: 'e'.repeat(64) });
    vi.mocked(signVotingFees).mockResolvedValueOnce({
      status,
      hash: cancelHash,
    });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    advanceReview();
    const prepare = { name: 'Prepare transaction' };
    const sign = { name: 'Sign and submit answer' };
    fireEvent.click(screen.getByRole('button', prepare));
    fireEvent.click(await screen.findByRole('button', sign));

    if (status === 'rejected') {
      expect(
        await screen.findByText('The transaction was rejected.'),
      ).toBeVisible();
      expect(screen.queryByRole('button', sign)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', prepare));
      await screen.findByRole('button', sign);
      expect(buildSurveyAnswer).toHaveBeenCalledTimes(2);
    } else {
      expect(
        await screen.findByText('Could not complete signing or submission.'),
      ).toBeVisible();
      expect(screen.getByRole('button', sign)).toBeEnabled();
      expect(buildSurveyAnswer).toHaveBeenCalledTimes(1);
    }
  },
);

test('does not prepare a governance response if the wallet did not enable CIP-95', async () => {
  session.read.mockReturnValue({
    data: {
      role: 'drep',
      credential: drepKeyHashToBech32(ed25519KeyHash('ab'.repeat(32))),
    },
  });
  const wallet = {
    getNetworkId: async () => CONFIGURED_NETWORK_ID,
    getExtensions: async () => [],
  };
  vi.stubGlobal('cardano', {
    fixture: { name: 'Test wallet', enable: async () => wallet },
  });
  show({ eligible_roles: [0] });
  fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
  fireEvent.click(screen.getByRole('radio', { name: 'First' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  advanceReview(true);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Use Test wallet' }),
  );
  expect(
    await screen.findByText(/CIP-95 governance signing enabled/),
  ).toBeVisible();
  expect(buildSurveyAnswer).not.toHaveBeenCalled();
  expect(signVotingFees).not.toHaveBeenCalled();
});

test.each(['site', 'role'] as const)(
  'uses the %s connection and catches account changes before signing',
  async (connection) => {
    const key = 'ab'.repeat(32);
    session.read.mockReturnValue({
      data: {
        role: 'drep',
        credential: drepKeyHashToBech32(ed25519KeyHash(key)),
      },
    });
    const getPubDRepKey = vi.fn(async () => key);
    const wallet = {
      getNetworkId: async () => CONFIGURED_NETWORK_ID,
      getExtensions: async () => [{ cip: 95 }],
      getUtxos: async () => ['funding-cbor'],
      getChangeAddress: async () => 'change-address',
      cip95: { getPubDRepKey, signData: vi.fn() },
    };
    connections[connection].mockReturnValue(wallet);
    const enable = vi.fn(async () => wallet);
    vi.stubGlobal('cardano', { fixture: { name: 'Test wallet', enable } });
    vi.mocked(buildSurveyAnswer).mockResolvedValueOnce(walletDraft);
    show({ eligible_roles: [0] });
    fireEvent.click(screen.getByRole('button', { name: 'Answer this survey' }));
    fireEvent.click(screen.getByRole('radio', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    advanceReview();
    expect(
      screen.queryByRole('button', { name: 'Use Test wallet' }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Prepare transaction' }),
    );
    expect(await screen.findByText(/Network fee/)).toBeVisible();
    expect(enable).not.toHaveBeenCalled();
    getPubDRepKey.mockResolvedValueOnce('cd'.repeat(32));
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign and submit answer' }),
    );
    expect(
      await screen.findByText(/does not match the credential/),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Use Test wallet' }),
    ).toBeVisible();
    expect(signVotingFees).not.toHaveBeenCalled();
  },
);

const actionRef = `${'e'.repeat(64)}#0`;
const ownPoll = {
  source: 'voting-center',
  eligible_roles: [0, 3],
  content_anchor: { url: 'ipfs://poll', hash },
  title: `Stakeholders view on gov action ${actionRef}`,
  action_ref: actionRef,
};
test.each([
  ['stakeholder', true, false],
  ['delegator', true, false],
  ['drep', false, true],
  [undefined, false, true],
])(
  'our own poll, signed in as %s: answers here %s, Voting Center %s',
  (role, answers, votingCenter) => {
    session.read.mockReturnValue({
      data: role ? { role, credential: 'fixture-key' } : undefined,
    });
    show(ownPoll, 'verified');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      ownPoll.title,
    );
    expect(
      Boolean(
        screen.queryByRole('button', { name: messages.surveyDetail.answer }),
      ),
    ).toBe(answers);
    const link = screen.queryByRole('link', {
      name: messages.surveyDetail.votingCenter,
    });
    expect(Boolean(link)).toBe(votingCenter);
    if (link)
      expect(link).toHaveAttribute(
        'href',
        expect.stringContaining('/voting-center/actions/gov_action1'),
      );
  },
);

test('names our own poll by its action and links to it, keeping the full title without a name', () => {
  const heading = () => screen.getByRole('heading', { level: 1 });
  const { rerender } = show(
    { ...ownPoll, action_title: 'Fund the treasury' },
    'verified',
  );
  expect(heading()).toHaveTextContent(/^Fund the treasury$/);
  expect(
    screen.getByRole('link', { name: 'Read the governance action' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/cardano-governance-actions/gov_action1'),
  );
  rerender(page(ownPoll, 'verified'));
  expect(heading()).toHaveTextContent(ownPoll.title);
});

test('a blank title or prompt reads as missing', () => {
  const title = () => screen.getByRole('heading', { level: 1 });
  const questions = [{ ...fixture.questions[0], prompt: ' ' }];
  const { rerender } = show({ title: ' ', questions });
  expect(title()).toHaveTextContent(/^Untitled survey$/);
  expect(screen.getByRole('heading', { name: 'Question 1' })).toBeVisible();
  // A blank action name does not hide the title we have.
  rerender(page({ action_title: ' ', questions }));
  expect(title()).toHaveTextContent(/^Survey fixture$/);
});

test('links our own poll to the action it is about, not to another action that names it', () => {
  show(
    {
      ...ownPoll,
      action_title: 'Fund the treasury',
      linked_actions: [{ tx_hash: 'f'.repeat(64), index: 0, valid: true }],
    },
    'verified',
  );
  expect(
    screen.getByRole('link', { name: 'Read the governance action' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining(
      `/cardano-governance-actions/${canonicalGovernanceActionId(actionRef)}`,
    ),
  );
});
