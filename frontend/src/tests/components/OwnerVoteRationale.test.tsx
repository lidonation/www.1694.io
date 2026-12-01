import { act } from '@testing-library/react';
import {
  startSession,
  endSession,
  sessionGeneration,
} from '@/auth/sessionState';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { blake2bHex } from 'blakejs';
import { rationaleVoteKey, writeRationaleReceipt } from '@/lib/voteRationale';
import { profileLookupId } from '@/lib/profileRoute';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { votesRow, VOTES_DREP } from '../fixtures/votes';
import { VoteRationaleEntry } from '@/components/votes/OwnerVoteRationale';
const m = vi.hoisted(() => ({
  owner: true,
  authenticated: true,
  stake: 'stakeA' as string | undefined,
  provider: 'hot_wallet',
  verify: vi.fn(),
  locate: vi.fn(),
  build: vi.fn(),
  sign: vi.fn(),
  upload: vi.fn(),
  check: vi.fn(),
  exists: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ isOwner: m.owner }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: m.authenticated,
    accountInfo: {
      stakeKeyBech32: m.stake,
      addressBech32: 'addr_test1fixture',
      dRepInfo: { dRepIdBech32: VOTES_DREP },
    },
    requestSignIn: m.signIn,
    activeProvider: m.provider,
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ buildVote: m.build, signAndSubmitTransaction: m.sign }),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/services/requests/verifyOwnership', () => ({
  verifyOwnership: m.verify,
}));
vi.mock('@/services/requests/getDRepGovActionsVotes', () => ({
  locateDRepGovAction: m.locate,
}));
vi.mock('@/services/requests/postPreparedProfileMetadata', () => ({
  postPreparedProfileMetadata: m.upload,
}));
vi.mock('@/services/requests/postMetadata', () => ({ postMetadata: m.check }));
vi.mock('@/services/requests/checkTxExists', () => ({
  checkTxExists: m.exists,
}));
vi.mock('@/services/requests/getEpochParams', () => ({
  default: async () => ({}),
}));
vi.mock('@/lib/accountDrafts', () => ({
  draftOwner: () => ({ stakeAddress: m.stake, network: 0 }),
}));
vi.mock('@/lib/profileLimits', () => ({
  getProfileLimits: async () => ({
    metadataBytes: 16000,
    anchorUrlBytes: 128,
    urlSchemes: ['https:', 'ipfs:'],
  }),
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK_ID: 0,
  CONFIGURED_NETWORK_NAME: 'Preview',
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/components/ui/ExternalLink', () => ({
  ExplorerLink: ({ id, label }: { id: string; label: string }) => (
    <a href={`https://preview.cardanoscan.io/transaction/${id}`}>{label}</a>
  ),
}));
const row = () => ({ ...votesRow(3), rationale: null });
let action = row();
let nextIndex = 100;
const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VoteRationaleEntry drepId={VOTES_DREP} action={action} />
    </NextIntlClientProvider>,
  );
async function openReview(text = '**Because** it matters') {
  fireEvent.click(screen.getByRole('button', { name: 'Add rationale' }));
  await screen.findByRole('textbox', { name: 'Rationale' });
  fireEvent.input(screen.getByRole('textbox', { name: 'Rationale' }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  await screen.findByText('A rationale is public and cannot be withdrawn');
}
async function host() {
  fireEvent.click(screen.getByRole('button', { name: 'Publish with my vote' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload metadata' }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Continue to signing' }),
    ).not.toBeDisabled(),
  );
}
beforeEach(() => {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (_: string, __: unknown, run: (lock: object) => unknown) =>
        run({}),
    },
  });
  startSession({
    stakeKey: 'stakeA',
    loginMethod: 'hot_wallet' as never,
    expiresAt: '2099-01-01T00:00:00Z',
  });
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  action = { ...row(), gov_action_proposal_index: nextIndex++ };
  m.owner = true;
  m.authenticated = true;
  m.stake = 'stakeA';
  m.provider = 'hot_wallet';
  m.verify.mockResolvedValue({ result: true });
  m.locate.mockImplementation(async () => ({
    found: true,
    page: { data: [action] },
  }));
  m.build.mockResolvedValue('vote-cert');
  m.sign.mockResolvedValue({ status: 'declined' });
  m.upload.mockResolvedValue('https://public.test/rationale');
  m.check.mockResolvedValue({ valid: true });
  m.exists.mockResolvedValue(false);
});
test('entry fails closed for unknown anchor, ownership, closed and unvoted actions', () => {
  action.rationale = undefined as never;
  const view = show();
  expect(screen.queryByRole('button')).toBeNull();
  action = row();
  m.owner = false;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VoteRationaleEntry drepId={VOTES_DREP} action={action} />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByRole('button')).toBeNull();
});
test('write/review derives the choice, safely renders Markdown and guards dirty dismissal', async () => {
  action.vote = 'No';
  show();
  await openReview('**Reason** <script>alert(1)</script>');
  expect(screen.getByText('Reason').tagName).toBe('STRONG');
  expect(document.querySelector('script')).toBeNull();
  expect(screen.getByText('Voted No')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Edit text' }));
  expect(screen.getByRole('textbox')).toHaveValue(
    '**Reason** <script>alert(1)</script>',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Keep writing' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Keep writing' }));
  expect(screen.getByRole('textbox')).toHaveValue(
    '**Reason** <script>alert(1)</script>',
  );
});
test('whitespace cannot advance; missing action identity explains unavailable Publish', async () => {
  action.gov_action_proposal_index = undefined as never;
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Add rationale' }));
  const input = await screen.findByRole('textbox');
  fireEvent.input(input, { target: { value: '  \n' } });
  expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled();
  fireEvent.input(input, { target: { value: 'Reason' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(
    screen.getByRole('button', { name: 'Publish with my vote' }),
  ).toBeDisabled();
  expect(
    screen.getByText(/action transaction hash and index are unavailable/),
  ).toBeVisible();
});
test('exact nonzero action identity and session voter reach shared signing; decline keeps text', async () => {
  action.gov_action_proposal_index = 7;
  show();
  await openReview();
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() => expect(m.sign).toHaveBeenCalled());
  expect(m.build).toHaveBeenCalledWith(
    'Yes',
    'ab'.repeat(32),
    7,
    VOTES_DREP,
    'https://public.test/rationale',
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
  await screen.findByText(/wallet declined/);
  fireEvent.click(screen.getByRole('button', { name: 'Edit text' }));
  expect(screen.getByRole('textbox')).toHaveValue('**Because** it matters');
});
test('fresh action closure blocks builder before signing', async () => {
  show();
  await openReview();
  await host();
  action = { ...action, status: 'expired' };
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await screen.findByText(/can no longer be re-sent/);
  expect(m.build).not.toHaveBeenCalled();
});
test('submitted is not Published; confirmation suppresses entry despite unsynced null', async () => {
  const hash = 'ef'.repeat(32);
  m.sign.mockImplementation(async (_t, _v, options) => {
    options.review.onSubmitting(hash);
    return { status: 'submitted', hash };
  });
  m.exists.mockResolvedValue(true);
  show();
  await openReview();
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await screen.findByText('Anchored on Preview with your Yes vote');
  expect(
    screen.getByRole('link', { name: 'View transaction' }),
  ).toHaveAttribute(
    'href',
    `https://preview.cardanoscan.io/transaction/${hash}`,
  );
  fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
  expect(screen.queryByRole('button', { name: 'Add rationale' })).toBeNull();
});
test('agent can discover named dialogs and safe actions; focus moves on state changes', async () => {
  show();
  const agent = createAgent();
  const press = async (label: string) => {
    const entry = agent
      .snapshot()
      .find(
        (item) =>
          item.component === 'button' && item.label === label && !item.offPage,
      );
    expect(entry, label).toBeTruthy();
    expect(
      (await agent.act({ steps: [{ ref: entry!.ref, action: 'press' }] })).ok,
    ).toBe(true);
  };
  await press('Add rationale');
  await screen.findByRole('textbox');
  expect(document.activeElement).toHaveTextContent('Write a rationale');
  fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Reason' } });
  await press('Review');
  expect(document.activeElement).toHaveTextContent('Review your rationale');
  await press('Edit text');
  expect(screen.getByRole('textbox')).toHaveValue('Reason');
});
test('hosting uploads the exact CIP-100 source bytes whose BLAKE2b-256 reaches the vote', async () => {
  show();
  await openReview('理由 **as written**');
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await waitFor(() => expect(m.build).toHaveBeenCalled());
  const text = m.upload.mock.calls[0][0];
  const document = JSON.parse(text);
  expect(document.body.comment).toBe('理由 **as written**');
  expect(document.hashAlgorithm).toBe('blake2b-256');
  expect(document['@context']['@language']).not.toBe('en-us');
  expect(m.build.mock.calls[0][5]).toBe(blake2bHex(text, undefined, 32));
});
test('session expiry and 401 self-host recovery preserve the text and exact address', async () => {
  const view = show();
  await openReview('Keep my explanation');
  fireEvent.click(screen.getByRole('button', { name: 'Publish with my vote' }));
  fireEvent.click(await screen.findByText('Use my own URL'));
  fireEvent.click(
    screen.getByRole('button', { name: 'Prepare metadata file' }),
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Download metadata' }),
    ).not.toBeDisabled(),
  );
  fireEvent.input(screen.getByRole('textbox', { name: 'Metadata URL' }), {
    target: { value: 'https://public.test/keep.jsonld' },
  });
  m.check.mockRejectedValueOnce({ response: { status: 401 } });
  fireEvent.click(screen.getByRole('button', { name: 'Check URL' }));
  await screen.findByRole('heading', { name: 'Sign in to continue' });
  m.authenticated = false;
  m.stake = undefined;
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VoteRationaleEntry drepId={VOTES_DREP} action={action} />
    </NextIntlClientProvider>,
  );
  m.authenticated = true;
  m.stake = 'stakeA';
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VoteRationaleEntry drepId={VOTES_DREP} action={action} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Return to Review' }));
  await screen.findByText('Keep my explanation');
  fireEvent.click(screen.getByRole('button', { name: 'Publish with my vote' }));
  fireEvent.click(await screen.findByText('Use my own URL'));
  expect(screen.getByRole('textbox', { name: 'Metadata URL' })).toHaveValue(
    'https://public.test/keep.jsonld',
  );
});
test('account change closes the old draft without offering it to the new account', async () => {
  const view = show();
  await openReview('Private unfinished draft');
  m.stake = 'stakeB';
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <VoteRationaleEntry drepId={VOTES_DREP} action={action} />
    </NextIntlClientProvider>,
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText('Private unfinished draft')).toBeNull();
});
test('ownership is checked on open and immediately before the shared signing builder', async () => {
  m.verify.mockResolvedValueOnce({ result: false });
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Add rationale' }));
  await screen.findByText(/Ownership could not be confirmed/);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(m.build).not.toHaveBeenCalled();
});
test('beforeSubmit rechecks closure and offline login-file signing uses the shared review', async () => {
  m.provider = 'cardano_signer';
  m.sign.mockImplementation(async (_t, _v, options) => {
    expect(options.disableSigning).toBe(true);
    expect(options.disableDownload).toBe(false);
    expect(options.review.autoSign).toBe(false);
    action = { ...action, status: 'expired' };
    await options.review.beforeSubmit('ef'.repeat(32));
  });
  show();
  await openReview();
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await screen.findByText(/can no longer be re-sent/);
  expect(m.exists).not.toHaveBeenCalled();
});
test('uncertain submission survives close/reopen and timeout; no new signing is offered', async () => {
  const key = rationaleVoteKey(
    {
      drepId: profileLookupId(VOTES_DREP)!,
      stakeAddress: 'stakeA',
      network: 0,
    },
    action,
  );
  writeRationaleReceipt(key, {
    hash: 'ef'.repeat(32),
    state: 'submitted',
    choice: 'Yes',
    startedAt: Date.now() - 6 * 60_000,
  });
  show();
  fireEvent.click(
    screen.getByRole('button', { name: 'View transaction status' }),
  );
  await screen.findByRole('heading', { name: 'Not confirmed in time' });
  expect(
    screen.queryByRole('button', { name: 'Publish with my vote' }),
  ).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Check transaction' }));
  await waitFor(() => expect(m.exists).toHaveBeenCalledTimes(2));
  expect(m.sign).not.toHaveBeenCalled();
});
test.each(['Yes', 'No', 'Abstain'] as const)(
  'Published labels retain the synced %s choice, never hard-coded Yes',
  async (choice) => {
    action.vote = choice;
    writeRationaleReceipt(
      rationaleVoteKey(
        {
          drepId: profileLookupId(VOTES_DREP)!,
          stakeAddress: 'stakeA',
          network: 0,
        },
        action,
      ),
      {
        hash: 'ef'.repeat(32),
        state: 'published',
        choice,
        startedAt: Date.now(),
      },
    );
    show();
    fireEvent.click(
      screen.getByRole('button', { name: 'View transaction status' }),
    );
    expect(
      screen.getByText(`Anchored on Preview with your ${choice} vote`),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish with my vote' }),
    ).toBeNull();
  },
);
test('a Published receipt retires once the synced chain anchor arrives', async () => {
  const key = rationaleVoteKey(
    {
      drepId: profileLookupId(VOTES_DREP)!,
      stakeAddress: 'stakeA',
      network: 0,
    },
    action,
  );
  writeRationaleReceipt(key, {
    hash: 'ef'.repeat(32),
    state: 'published',
    choice: 'Yes',
    startedAt: Date.now(),
  });
  action = {
    ...action,
    rationale: { url: 'https://public.test/r', hash: 'ab'.repeat(32) },
  } as never;
  show();
  await waitFor(() => expect(localStorage.getItem(key)).toBeNull());
  expect(screen.queryByRole('button')).toBeNull();
});
test('a submitted receipt stays visible after an unrelated synced anchor', () => {
  const key = rationaleVoteKey(
    {
      drepId: profileLookupId(VOTES_DREP)!,
      stakeAddress: 'stakeA',
      network: 0,
    },
    action,
  );
  writeRationaleReceipt(key, {
    hash: 'ef'.repeat(32),
    state: 'submitted',
    choice: 'Yes',
    startedAt: Date.now(),
  });
  action = {
    ...action,
    rationale: { url: 'https://public.test/r', hash: 'ab'.repeat(32) },
  } as never;
  show();
  expect(
    screen.getByRole('button', { name: 'View transaction status' }),
  ).toBeVisible();
  expect(localStorage.getItem(key)).not.toBeNull();
});
test('malformed send receipts fail closed rather than offering another transaction', async () => {
  const key = rationaleVoteKey(
    {
      drepId: profileLookupId(VOTES_DREP)!,
      stakeAddress: 'stakeA',
      network: 0,
    },
    action,
  );
  localStorage.setItem(key, '{broken');
  show();
  expect(screen.getByRole('button', { name: 'Add rationale' })).toBeDisabled();
  expect(screen.getByText(/Transaction status cannot be read/)).toBeVisible();
});
test('a failed durable send checkpoint stops before submission and does not claim Submitted', async () => {
  m.sign.mockImplementation(async (_t, _v, options) => {
    const storage = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementationOnce(() => {
        throw new Error('Storage unavailable');
      });
    try {
      options.review.onSubmitting('ef'.repeat(32));
    } finally {
      storage.mockRestore();
    }
    throw new Error('This point must not be reached');
  });
  show();
  await openReview();
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await screen.findByText(/operation could not complete/);
  expect(
    screen.queryByRole('heading', { name: 'Transaction submitted' }),
  ).toBeNull();
  expect(m.exists).not.toHaveBeenCalled();
});
test('expiry outside hosting still recovers through Review and keeps the source', async () => {
  show();
  await openReview('Keep during expiry');
  act(() => endSession(sessionGeneration()));
  await screen.findByRole('heading', { name: 'Sign in to continue' });
  startSession({
    stakeKey: 'stakeA',
    loginMethod: 'hot_wallet' as never,
    expiresAt: '2099-01-01T00:00:00Z',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Return to Review' }));
  await screen.findByRole('heading', { name: 'Review your rationale' });
  expect(screen.getByText('Keep during expiry')).toBeVisible();
});
test('a signing attempt from an ended session cannot submit after the same account reconnects', async () => {
  m.sign.mockImplementation(async (_t, _v, options) => {
    act(() => endSession(sessionGeneration()));
    startSession({
      stakeKey: 'stakeA',
      loginMethod: 'hot_wallet' as never,
      expiresAt: '2099-01-01T00:00:00Z',
    });
    await options.review.beforeSubmit('ef'.repeat(32));
  });
  show();
  await openReview();
  await host();
  fireEvent.click(screen.getByRole('button', { name: 'Continue to signing' }));
  await screen.findByRole('heading', { name: 'Sign in to continue' });
  expect(m.exists).not.toHaveBeenCalled();
});
