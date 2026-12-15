import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { CardanoSignerSignIn } from '@/components/organisms/CardanoSignerSignIn';
import { parseSignerJSON, signerCommand } from '@/auth/cardanoSigner';
import { AuthMethod } from '../../../types/auth';
const mocks = vi.hoisted(() => ({ challenge: vi.fn(), connect: vi.fn() }));
vi.mock('@/services/requests/cardanoSignerChallenge', () => ({
  cardanoSignerChallenge: mocks.challenge,
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ connectWallet: mocks.connect }),
}));
vi.mock('@/constants', () => ({ CONFIGURED_NETWORK_ID: 0 }));
const challenge = {
  challengeId: 'e011b7ca-3e21-4eef-8380-123c9cb15f07',
  stakeAddress: 'stake_test1uq',
  dataHex: 'abcd',
  expiresAt: '2099-01-01T00:00:00.000Z',
  networkId: 0,
};
const json = JSON.stringify({ COSE_Sign1_hex: '84ab', COSE_Key_hex: 'a4ab' });
function mount(props = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CardanoSignerSignIn {...props} />
    </NextIntlClientProvider>,
  );
}
async function getData() {
  fireEvent.input(screen.getByRole('textbox', { name: 'Stake address' }), {
    target: { value: challenge.stakeAddress },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Get signing data' }));
  await waitFor(() => expect(mocks.challenge).toHaveBeenCalled());
  await screen.findByRole('textbox', { name: 'CardanoSigner JSON response' });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.challenge.mockResolvedValue(challenge);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});
test('bounds JSON parsing and accepts only a COSE response, never a reusable login file', () => {
  expect(parseSignerJSON(json)).toEqual({ signature: '84ab', key: 'a4ab' });
  for (const invalid of [
    '',
    'null',
    '[]',
    '{',
    '{}',
    JSON.stringify({ COSE_Sign1_hex: 'xyz', COSE_Key_hex: '00' }),
    ' '.repeat(70000),
    JSON.stringify({ signatures: { vkey: 'a4', signature: '84' } }),
  ])
    expect(() => parseSignerJSON(invalid)).toThrow();
  expect(signerCommand(challenge)).toContain('--data-hex "abcd"');
  expect(signerCommand(challenge)).toContain('--testnet');
  expect(signerCommand({ ...challenge, networkId: 1 })).not.toContain(
    '--testnet',
  );
  expect(signerCommand(challenge)).not.toContain('--data-file');
});
test.each([false, true])(
  'named SDK fields guide copy/paste and sign in with remembered preference=%s',
  async (rememberMe) => {
    const agent = createAgent();
    const signedIn = vi.fn();
    mount({ onSignedIn: signedIn, rememberMe });
    expect(
      screen.getByRole('button', { name: 'Get signing data' }),
    ).toBeDisabled();
    await getData();
    expect(mocks.challenge).toHaveBeenCalledWith(
      challenge.stakeAddress,
      expect.any(AbortSignal),
    );
    expect(
      screen.getByRole('link', { name: /CardanoSigner documentation/ }),
    ).toHaveAttribute('target', '_blank');
    const controls = agent
      .snapshot()
      .filter((x) => !x.offPage && x.component !== 'more');
    controls.forEach((x) => expect(x.label, x.component).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Copy command' }));
    await screen.findByText('Command copied');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      signerCommand(challenge),
    );
    fireEvent.input(
      screen.getByRole('textbox', { name: 'CardanoSigner JSON response' }),
      { target: { value: json } },
    );
    mocks.connect.mockResolvedValue({
      success: true,
      accountInfo: { stakeKeyBech32: challenge.stakeAddress },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Sign in with CardanoSigner' }),
    );
    await waitFor(() =>
      expect(signedIn).toHaveBeenCalledWith(challenge.stakeAddress),
    );
    expect(mocks.connect).toHaveBeenCalledWith(
      AuthMethod.CARDANO_SIGNER,
      expect.objectContaining({ challenge, signatureJSON: json, rememberMe }),
    );
    expect(
      screen.getByRole('button', { name: 'Choose signature file' }),
    ).toBeVisible();
  },
);
test('a signature JSON file uses the same sign-in endpoint as pasted JSON', async () => {
  mount();
  await getData();
  mocks.connect.mockResolvedValue({ success: true });
  const file = new File([json], 'signature.json', { type: 'application/json' });
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(mocks.connect).toHaveBeenCalledWith(
      AuthMethod.CARDANO_SIGNER,
      expect.objectContaining({ challenge, signatureJSON: json }),
    ),
  );
});
test('copy failure is visible and JSON errors stay recoverable without a server login', async () => {
  mount();
  await getData();
  vi.mocked(navigator.clipboard.writeText).mockRejectedValue(
    new Error('denied'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy data hex' }));
  await screen.findByText('Copy failed. Select the text and copy it manually.');
  fireEvent.input(
    screen.getByRole('textbox', { name: 'CardanoSigner JSON response' }),
    { target: { value: '{}' } },
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign in with CardanoSigner' }),
  );
  await screen.findByText(
    /Paste the JSON output containing COSE_Sign1_hex and COSE_Key_hex/,
  );
  expect(mocks.connect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(screen.getByRole('textbox', { name: 'Stake address' })).toBeVisible();
});
test('server expiry asks for fresh data; unmount aborts and ignores late success', async () => {
  let resolve: (value: unknown) => void = () => {};
  const signedIn = vi.fn();
  const view = mount({ onSignedIn: signedIn });
  await getData();
  fireEvent.input(
    screen.getByRole('textbox', { name: 'CardanoSigner JSON response' }),
    { target: { value: json } },
  );
  mocks.connect.mockResolvedValueOnce({
    success: false,
    errorCode: 'challenge_expired',
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign in with CardanoSigner' }),
  );
  await screen.findByText(/This challenge expired or was already used/);
  mocks.connect.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Sign in with CardanoSigner' }),
  );
  const signal = mocks.connect.mock.calls.at(-1)![1].signal;
  view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () =>
    resolve({ success: true, accountInfo: { stakeKeyBech32: 'late' } }),
  );
  expect(signedIn).not.toHaveBeenCalled();
});
test('an unusable address from the server is reported as an address problem', async () => {
  mocks.challenge.mockResolvedValue({
    ...challenge,
    stakeAddress: 'stake_test1"; rm -rf ~',
  });
  mount();
  fireEvent.input(screen.getByRole('textbox', { name: 'Stake address' }), {
    target: { value: challenge.stakeAddress },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Get signing data' }));
  await screen.findByText(messages.cardanoSigner.invalidAddress);
  expect(
    screen.queryByRole('textbox', { name: 'CardanoSigner command' }),
  ).toBeNull();
});
