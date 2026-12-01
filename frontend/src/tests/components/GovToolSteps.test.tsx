import { createAgent } from '@ui-sdk/react/agent';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import GovToolUserNameModal from '@/components/organisms/GovtoolUserNameModal';
import SaveJwtModal from '@/components/molecules/SaveJwtTokenModal';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  create: vi.fn(),
  discard: vi.fn(),
  close: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  challenge: vi.fn(),
  login: vi.fn(),
  sign: vi.fn(),
  isDRep: false,
}));
vi.mock('@/services/requests/postUsernameToGovTool', () => ({
  postUsernameToGovTool: mocks.post,
}));
vi.mock('@/services/requests/govtoolSession', () => ({
  keepGovtoolSignin: mocks.create,
  discardGovtoolSignin: mocks.discard,
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addSuccessAlert: mocks.success,
    addErrorAlert: mocks.error,
    addWarningAlert: mocks.warning,
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isDRep: mocks.isDRep, dRepId: 'drep1' },
    activeWallet: 'hotWallet',
    signMessage: mocks.sign,
  }),
}));
vi.mock('@/lib', () => ({ deleteDataFromSession: vi.fn() }));
vi.mock('@/services/requests/getPdfChallenge', () => ({
  getPdfChallenge: mocks.challenge,
}));
vi.mock('@/services/requests/loginUserToPdf', () => ({
  loginUserToPdf: mocks.login,
}));

const bridge = createAgent();
const username = () =>
  renderUi(
    <GovToolUserNameModal hideCloseButton={false} onClose={mocks.close} />,
  );
const signin = () => renderUi(<SaveJwtModal onClose={mocks.close} />);
const input = () => screen.getByRole('textbox', { name: 'Username' });
const enter = (value: string) =>
  fireEvent.change(input(), { target: { value } });
const save = () => screen.getByRole('button', { name: 'Save username' });
const keep = () =>
  screen.getByRole('button', { name: 'Yes, keep me signed in' });
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 30)));
function deferred() {
  let resolve!: () => void;
  let reject!: () => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = () => no(new Error('upstream unavailable'));
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.isDRep = false;
  mocks.post.mockResolvedValue({});
  mocks.create.mockResolvedValue({});
  mocks.discard.mockResolvedValue({});
  mocks.challenge.mockResolvedValue({ message: 'challenge' });
  mocks.sign.mockResolvedValue({ signature: 'signed' });
  mocks.login.mockResolvedValue({ jwt: 'fixture' });
});

describe('GovTool username', () => {
  test('the SDK bridge can discover controls and update the validated field', async () => {
    username();
    await settle();
    const controls = bridge
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== 'more');
    for (const entry of controls) expect(entry.label).toBeTruthy();
    expect(controls.map((entry) => entry.label)).toEqual(
      expect.arrayContaining(['Username', 'Save username', 'Not now', 'Close']),
    );
    await act(async () => {
      const result = await bridge.act({
        steps: [{ ref: 'Username', action: 'setValue', args: ['ada'] }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(input()).toHaveValue('ada');
    expect(save()).toBeEnabled();
  });
  test('explains public ownership, shows the rule and starts disabled', async () => {
    username();
    await settle();
    expect(
      screen.getByRole('dialog', { name: 'Choose a GovTool username' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Saved on GovTool')).toBeInTheDocument();
    expect(
      screen.getByText(/GovTool needs a public username/),
    ).toBeInTheDocument();
    expect(input()).toHaveAccessibleDescription(/1 to 30 characters/);
    expect(save()).toBeDisabled();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(
      true,
    );
    await expectNoAxeViolations(screen.getByRole('dialog'));
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  test.each([
    ['a', true],
    ['a0._', true],
    ['0a', true],
    ['a'.repeat(30), true],
    ['a'.repeat(31), false],
    ['123', false],
    ['_ada', false],
    ['.ada', false],
    ['Ada', false],
    ['ada lovelace', false],
    ['ada!', false],
    ['é', false],
    ['', false],
  ])('preserves validation for %s', (value, valid) => {
    username();
    enter(value);
    expect(save().hasAttribute('disabled')).toBe(!valid);
    if (value && !valid) {
      expect(input()).toHaveAttribute('aria-invalid', 'true');
      expect(input()).toHaveAccessibleDescription(/lower-case letters/);
    }
  });
  test('invalid input is linked to an announced error and cannot submit', async () => {
    username();
    enter('_ada');
    expect(input()).toHaveAccessibleDescription(
      /cannot start with a period or underscore/,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.submit(input().closest('form')!);
    expect(mocks.post).not.toHaveBeenCalled();
    await expectNoAxeViolations(screen.getByRole('dialog'));
  });
  test('pending prevents duplicates and dismissal; failure keeps input and retries in place', async () => {
    const pending = deferred();
    mocks.post.mockReturnValueOnce(pending.promise);
    username();
    enter('  ada_lovelace  ');
    fireEvent.click(save());
    expect(input()).toHaveValue('ada_lovelace');
    expect(input()).toBeDisabled();
    expect(screen.getByRole('button', { name: /Saving/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    fireEvent.submit(input().closest('form')!);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await settle();
    expect(mocks.close).not.toHaveBeenCalled();
    expect(mocks.post).toHaveBeenCalledOnce();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    await act(async () => pending.reject());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not save the username',
    );
    expect(input()).toHaveValue('ada_lovelace');
    expect(save()).toBeEnabled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    fireEvent.click(save());
    await settle();
    expect(mocks.post).toHaveBeenLastCalledWith({
      govtoolUsername: 'ada_lovelace',
    });
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  test('a GovTool rejection asks for another username instead of claiming no response', async () => {
    mocks.post.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 409'), {
        isAxiosError: true,
        response: { status: 409 },
      }),
    );
    username();
    enter('ada');
    fireEvent.click(save());
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /did not accept this username/,
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent(/did not respond/);
    expect(input()).toHaveValue('ada');
    expect(mocks.close).not.toHaveBeenCalled();
  });
  test('the app default hides the close button but still offers Not now', async () => {
    renderUi(<GovToolUserNameModal hideCloseButton onClose={mocks.close} />);
    await settle();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  test('retains DRep verification after a successful save', async () => {
    mocks.isDRep = true;
    username();
    enter('ada');
    fireEvent.click(save());
    await settle();
    expect(mocks.challenge).toHaveBeenCalledWith({
      query: '?identifier=drep1',
    });
    expect(mocks.login).toHaveBeenCalledWith({
      identifier: 'drep1',
      signedMessage: {
        signature: 'signed',
        expectedSignedMessage: 'challenge',
      },
    });
    expect(mocks.login).toHaveBeenCalledOnce();
  });
});

describe('GovTool sign-in', () => {
  test('uses human wording and declining makes no save request', async () => {
    signin();
    await settle();
    expect(
      screen.getByRole('dialog', { name: 'Stay signed in to GovTool?' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Held by 1694.io')).toBeInTheDocument();
    expect(screen.getByRole('dialog').textContent).not.toMatch(/token/i);
    const controls = bridge
      .snapshot()
      .filter((entry) => !entry.offPage && entry.component !== 'more');
    for (const entry of controls) expect(entry.label).toBeTruthy();
    expect(controls.map((entry) => entry.label)).toEqual(
      expect.arrayContaining([
        'Yes, keep me signed in',
        'No, ask me each time',
        'Close',
      ]),
    );
    await expectNoAxeViolations(screen.getByRole('dialog'));
    fireEvent.click(
      screen.getByRole('button', { name: 'No, ask me each time' }),
    );
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.discard).toHaveBeenCalledOnce();
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  test('pending blocks repeats/dismissal, failure stays open, retry keeps the request contract', async () => {
    const pending = deferred();
    mocks.create.mockReturnValueOnce(pending.promise);
    signin();
    fireEvent.click(keep());
    expect(screen.getByRole('button', { name: /Saving/ })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(
      screen.getByRole('button', { name: 'No, ask me each time' }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Saving/ }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await settle();
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.close).not.toHaveBeenCalled();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    await act(async () => pending.reject());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We could not save your GovTool sign-in',
    );
    expect(keep()).toBeEnabled();
    expect(mocks.close).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    await expectNoAxeViolations(screen.getByRole('dialog'));
    fireEvent.click(keep());
    await settle();
    expect(mocks.create).toHaveBeenLastCalledWith();
    expect(mocks.discard).not.toHaveBeenCalled();
    expect(mocks.close).toHaveBeenCalledOnce();
  });
  test('allows keyboard dismissal before any save', async () => {
    signin();
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await settle();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.discard).toHaveBeenCalledOnce();
  });
  test('a failed discard still closes without an error', async () => {
    mocks.discard.mockRejectedValueOnce(new Error('offline'));
    signin();
    fireEvent.click(
      screen.getByRole('button', { name: 'No, ask me each time' }),
    );
    await settle();
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.error).not.toHaveBeenCalled();
  });
});
