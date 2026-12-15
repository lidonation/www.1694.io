import { StrictMode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { bech32 } from 'bech32';
import { beforeEach, expect, test, vi } from 'vitest';
import { AuthMethod } from '../../../types/auth';
import { DRepClaimAfterLogin } from '@/components/ownership/DRepClaimAfterLogin';
import { renderUi } from '../components/ui/helpers';
import type { SignInIntent } from '@/auth/sessionState';

const {
  state,
  claims,
  issue,
  claim,
  sign,
  success,
  error,
  invalidate,
  registration,
} = vi.hoisted(() => ({
  state: {
    generation: 7,
    login: 7 as number | null,
    open: false,
    intent: null as SignInIntent | null,
    registered: true,
    browser: true,
    stake: '',
  },
  claims: vi.fn(),
  issue: vi.fn(),
  claim: vi.fn(),
  sign: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  invalidate: vi.fn(),
  registration: vi.fn(),
}));
const drep = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 3)));
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${'03'.repeat(28)}`, 'hex')),
);
const other = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 4)));
const challenge = {
  challengeId: 'new-challenge',
  drepId: drep,
  message: '1694.io claim:nonce',
};
vi.mock('@/auth/sessionState', () => ({
  sessionGeneration: () => state.generation,
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    claimLogin: state.login,
    pendingIntent: state.intent,
    takeIntent: () => {
      const intent = state.intent;
      state.intent = null;
      return intent;
    },
    accountInfo: {
      stakeKeyBech32: state.stake,
      dRepInfo: {
        isDRep: state.registered,
        dRepId: '03'.repeat(28),
        dRepIdBech32: cip129,
      },
    },
    activeProvider: state.browser
      ? AuthMethod.HOT_WALLET
      : AuthMethod.CARDANO_SIGNER,
    walletApi: { cip95: { signData: sign } },
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useModals: () => ({ loginModal: { isOpen: state.open } }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: success,
    addErrorAlert: error,
  }),
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({ invalidateQueries: invalidate }),
}));
vi.mock('@/services/requests/getSessionClaimedProfiles', () => ({
  getSessionClaimedProfiles: claims,
}));
vi.mock('@/services/requests/getDRepRegStatus', () => ({
  getDRepRegStatus: registration,
}));
vi.mock('@/services/requests/claimProof', () => ({ getClaimChallenge: issue }));
vi.mock('@/services/requests/postAddDRep', () => ({ postNewDRep: claim }));

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(state, {
    generation: 7,
    login: 7,
    open: false,
    intent: null,
    registered: true,
    browser: true,
    stake: '',
  });
  claims.mockResolvedValue([]);
  issue.mockResolvedValue(challenge);
  registration.mockResolvedValue({ registered: true });
  sign.mockResolvedValue({ key: 'signed-key', signature: 'signed-message' });
  claim.mockResolvedValue({});
});

const view = () => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <StrictMode>
      <DRepClaimAfterLogin />
    </StrictMode>
  </NextIntlClientProvider>
);

test('a fresh login starts the claim once after the login overlay closes', async () => {
  state.open = true;
  const { rerender } = renderUi(view());
  expect(claims).not.toHaveBeenCalled();
  state.open = false;
  rerender(view());
  await waitFor(() => expect(success).toHaveBeenCalledOnce());
  expect(claims).toHaveBeenCalledOnce();
  expect(issue).toHaveBeenCalledExactlyOnceWith(drep);
  expect(sign).toHaveBeenCalledExactlyOnceWith(
    '03'.repeat(28),
    Buffer.from(challenge.message).toString('hex'),
  );
  expect(claim).toHaveBeenCalledExactlyOnceWith({
    drep_bech32: drep,
    claimProof: {
      challengeId: challenge.challengeId,
      kind: 'message',
      key: 'signed-key',
      signature: 'signed-message',
    },
  });
  expect(invalidate).toHaveBeenCalledOnce();
});

test('an existing claim with another encoding does not prompt for a signature', async () => {
  claims.mockResolvedValue([{ claimedDRepBech32: drep }]);
  renderUi(view());
  await waitFor(() => expect(claims).toHaveBeenCalledOnce());
  expect(issue).not.toHaveBeenCalled();
  expect(sign).not.toHaveBeenCalled();
});

test.each(['restored', 'not registered', 'wrong target'] as const)(
  'does not start signing on %s',
  async (scenario) => {
    if (scenario === 'restored') state.login = null;
    if (scenario === 'not registered') state.registered = false;
    if (scenario === 'wrong target')
      state.intent = { kind: 'claim', drepId: other };
    renderUi(view());
    await act(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    expect(claims).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
    if (scenario === 'wrong target') expect(error).toHaveBeenCalledOnce();
  },
);

test.each(['file login', 'wallet cannot sign'] as const)(
  '%s offers offline DRep-key proof',
  async (scenario) => {
    if (scenario === 'file login') state.browser = false;
    else sign.mockRejectedValue(new Error('Not supported'));
    renderUi(view());
    const dialog = await screen.findByRole('dialog', {
      name: 'Claim your DRep profile',
    });
    expect(
      await within(dialog).findByText(/Do not upload your private key/),
    ).toBeVisible();
    expect(
      within(dialog).getByText(/--secret-key drep.skey/),
    ).toHaveTextContent(drep);
    expect(claim).not.toHaveBeenCalled();
    if (!state.browser) expect(sign).not.toHaveBeenCalled();
  },
);

test.each(['dismissal', 'session change'] as const)(
  'discards a late signature after %s',
  async (scenario) => {
    let resolve!: (value: object) => void;
    sign.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { rerender } = renderUi(view());
    const dialog = await screen.findByRole('dialog', {
      name: 'Claim your DRep profile',
    });
    if (scenario === 'dismissal')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    else {
      state.generation++;
      rerender(view());
    }
    await act(async () =>
      resolve({ key: 'late-key', signature: 'late-signature' }),
    );
    expect(claim).not.toHaveBeenCalled();
  },
);

test('a server refusal leaves login intact and allows starting again', async () => {
  claim.mockRejectedValueOnce(new Error('Proof rejected'));
  const agent = createAgent();
  renderUi(view());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'You’re still signed in',
  );
  expect(success).not.toHaveBeenCalled();
  await agent.act({ steps: [{ ref: 'Try again', action: 'press' }] });
  await waitFor(() => expect(success).toHaveBeenCalledOnce());
  expect(issue).toHaveBeenCalledTimes(2);
});

test.each(['first sign-in', 'existing session'])(
  '%s can claim the selected DRep without a wallet DRep key',
  async (entry) => {
    state.stake = 'stake_fixture';
    state.registered = false;
    if (entry === 'existing session') state.login = null;
    state.intent = { kind: 'claim', drepId: other };
    issue.mockResolvedValue({ ...challenge, drepId: other });
    renderUi(view());
    const button = await screen.findByRole('button', { name: 'Sign offline' });
    expect(screen.getByText(new RegExp(other))).toBeVisible();
    expect(issue).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByText(/--secret-key drep.skey/)).toHaveTextContent(
      other,
    );
    expect(registration).toHaveBeenCalledExactlyOnceWith(other);
    expect(issue).toHaveBeenCalledExactlyOnceWith(other);
    expect(sign).not.toHaveBeenCalled();
    const upload = document.querySelector('input[type="file"]')!;
    fireEvent.change(upload, {
      target: {
        files: [
          {
            size: 30,
            text: async () =>
              JSON.stringify({ COSE_Sign1_hex: 'a1b2', COSE_Key_hex: 'c3d4' }),
          },
        ],
      },
    });
    await waitFor(() => expect(success).toHaveBeenCalledOnce());
    expect(claim).toHaveBeenCalledExactlyOnceWith({
      drep_bech32: other,
      claimProof: {
        challengeId: challenge.challengeId,
        kind: 'message',
        key: 'c3d4',
        signature: 'a1b2',
      },
    });
  },
);

test('an unreadable registration can be retried for the selected DRep', async () => {
  state.stake = 'stake_fixture';
  state.intent = { kind: 'claim', drepId: other };
  registration.mockResolvedValueOnce({});
  issue.mockResolvedValue({ ...challenge, drepId: other });
  renderUi(view());
  fireEvent.click(await screen.findByRole('button', { name: 'Sign offline' }));
  const retry = await screen.findByRole('button', { name: /retry|try again/i });
  expect(issue).not.toHaveBeenCalled();
  fireEvent.click(retry);
  await waitFor(() => expect(issue).toHaveBeenCalledExactlyOnceWith(other));
  expect(sign).not.toHaveBeenCalled();
});

test('an unregistered target cannot obtain an offline challenge', async () => {
  state.stake = 'stake_fixture';
  state.intent = { kind: 'claim', drepId: other };
  registration.mockResolvedValue({ registered: false });
  renderUi(view());
  fireEvent.click(await screen.findByRole('button', { name: 'Sign offline' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Only registered');
  expect(issue).not.toHaveBeenCalled();
  expect(claim).not.toHaveBeenCalled();
});

test('another account’s claim stops offline proof before any submission', async () => {
  state.stake = 'stake_fixture';
  state.intent = { kind: 'claim', drepId: other };
  issue.mockRejectedValue({ isAxiosError: true, response: { status: 409 } });
  renderUi(view());
  fireEvent.click(await screen.findByRole('button', { name: 'Sign offline' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Another account already manages',
  );
  expect(claim).not.toHaveBeenCalled();
  expect(success).not.toHaveBeenCalled();
});
