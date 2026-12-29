import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { DrepRegistration } from '@/components/dreps/DrepRegistration';
import { findReceipt } from '@/lib/transactions/receipts';
import { renderUi } from './ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';

const { hash, ...mocks } = vi.hoisted(() => ({
  hash: 'ab'.repeat(32),
  api: { signTx: vi.fn(), submitTx: vi.fn() },
  address: 'address',
  connect: vi.fn(),
  status: vi.fn(),
  params: vi.fn(),
  build: vi.fn(),
  inputs: vi.fn(),
  upload: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  ModalType: { LOGIN: 'login' },
  useModals: () => ({ openModal: mocks.connect }),
  useWallet: () => ({
    walletApi: mocks.api,
    wallet: { address: mocks.address },
  }),
}));
vi.mock('@/lib/cardano/drepRegistration', () => ({
  registrationIdentity: () => ({
    id: 'drep1test',
    keyHash: 'key',
    change: 'change',
  }),
  registrationStatus: mocks.status,
  registrationParameters: mocks.params,
  registrationInputs: mocks.inputs,
  prepareRegistration: mocks.build,
  RegistrationError: class extends Error {},
}));
vi.mock('@/lib/cardano/transaction', () => ({
  assembleSignedTransaction: () => 'signed',
  transactionId: () => hash,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push, replace: push, prefetch: vi.fn() }),
  useParams: () => ({ locale: 'en' }),
}));
vi.mock('@/services/requests/postPreparedProfileMetadata', () => ({
  postPreparedProfileMetadata: mocks.upload,
}));
vi.mock('@/components/dreps/RegistrationProfile', () => ({
  RegistrationProfile: ({
    onContinue,
  }: {
    onContinue: (text?: string) => void;
  }) => (
    <>
      <input aria-label="Profile draft" />
      <button onClick={() => onContinue()}>Skip profile</button>
      <button onClick={() => onContinue('{"body":{"givenName":"Test"}}')}>
        Publish profile
      </button>
    </>
  ),
}));

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  mocks.status.mockResolvedValue({ registered: false, retired: false });
  mocks.params.mockResolvedValue({
    deposit: '713000000',
    protocol: { min_fee_b: 100000 },
  });
  mocks.inputs.mockResolvedValue({ balance: BigInt(800000000) });
  mocks.build.mockResolvedValue({
    fee: BigInt(176000),
    transaction: 'unsigned',
  });
  mocks.api.signTx.mockResolvedValue('witness');
  mocks.api.submitTx.mockResolvedValue(hash);
  mocks.upload.mockResolvedValue('https://ipfs.example/ipfs/cid');
});

async function next() {
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
}

async function reachReview(publish = false) {
  renderUi(<DrepRegistration />);
  await next();
  await screen.findByText(wholeText('Refundable deposit: ₳ 713'));
  await next();
  fireEvent.click(
    await screen.findByRole('button', {
      name: publish ? 'Publish profile' : 'Skip profile',
    }),
  );
}

test('blocks already registered credentials and links to their profile', async () => {
  mocks.status.mockResolvedValue({ registered: true });
  renderUi(<DrepRegistration />);
  expect(
    await screen.findByRole('link', { name: 'Open profile to edit' }),
  ).toHaveAttribute('href', '/en/dreps/drep1test');
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
  expect(mocks.params).not.toHaveBeenCalled();
});

test('blocks progressing if live protocol parameters cannot be read', async () => {
  mocks.params.mockRejectedValue(new Error('offline'));
  renderUi(<DrepRegistration />);
  await next();
  expect(
    await screen.findByText(/live deposit could not be read/),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Continue' }),
  ).not.toBeInTheDocument();
});

test('reviews the wallet-paid fee and opens the page of the submitted hash without publishing an omitted profile', async () => {
  await reachReview();
  expect(await screen.findByText('₳ 0.176')).toBeVisible();
  expect(screen.getByText('No profile attached')).toBeVisible();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign and submit' }),
  );
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(push.mock.calls[0][0]).toBe(`/en/transactions/${hash}`);
  expect(findReceipt(hash)?.subject).toEqual({
    kind: 'registration',
    drepId: 'drep1test',
    depositLovelace: '713000000',
  });
  expect(mocks.api.signTx).toHaveBeenCalledExactlyOnceWith('unsigned', false);
  expect(mocks.api.submitTx).toHaveBeenCalledExactlyOnceWith('signed');
  expect(mocks.upload).not.toHaveBeenCalled();
});

test('publishes the selected profile before review and never submits a declined signature', async () => {
  mocks.api.signTx.mockRejectedValue({ code: 2 });
  await reachReview(true);
  expect(
    await screen.findByText('https://ipfs.example/ipfs/cid'),
  ).toBeVisible();
  expect(mocks.build.mock.lastCall?.[3]).toMatchObject({
    anchorUrl: 'https://ipfs.example/ipfs/cid',
    anchorDataHash: expect.stringMatching(/^[\da-f]{64}$/),
  });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign and submit' }),
  );
  expect(
    await screen.findByText('You declined. Nothing was sent.'),
  ).toBeVisible();
  expect(mocks.api.submitTx).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});

test('keeps unsent profile fields when moving back through the wizard', async () => {
  renderUi(<DrepRegistration />);
  await next();
  await screen.findByText(wholeText('Refundable deposit: ₳ 713'));
  await next();
  fireEvent.change(screen.getByRole('textbox', { name: 'Profile draft' }), {
    target: { value: 'My draft' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(
    screen.queryByRole('textbox', { name: 'Profile draft' }),
  ).not.toBeInTheDocument();
  await next();
  expect(screen.getByRole('textbox', { name: 'Profile draft' })).toHaveValue(
    'My draft',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await next();
  await screen.findByText(wholeText('Refundable deposit: ₳ 713'));
  await next();
  expect(screen.getByRole('textbox', { name: 'Profile draft' })).toHaveValue(
    'My draft',
  );
  expect(mocks.upload).not.toHaveBeenCalled();
});

test('restarts eligibility when the wallet API is replaced for the same address', async () => {
  const view = renderUi(<DrepRegistration />);
  await next();
  await screen.findByText(wholeText('Refundable deposit: ₳ 713'));
  await next();
  fireEvent.click(screen.getByRole('button', { name: 'Skip profile' }));
  await screen.findByRole('button', { name: 'Sign and submit' });
  mocks.api = { signTx: vi.fn(), submitTx: vi.fn() };
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DrepRegistration />
    </NextIntlClientProvider>,
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Sign and submit' }),
    ).not.toBeInTheDocument(),
  );
  expect(await screen.findByRole('button', { name: 'Continue' })).toBeVisible();
});

test('asks for a fresh review when the deposit changes before signing', async () => {
  await reachReview();
  await screen.findByRole('button', { name: 'Sign and submit' });
  mocks.params.mockResolvedValue({
    deposit: '714000000',
    protocol: { min_fee_b: 100000 },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign and submit' }));
  expect(await screen.findByText(/deposit or fee changed/)).toBeVisible();
  expect(screen.getByText('₳ 714')).toBeVisible();
  expect(mocks.api.signTx).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sign and submit' }));
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(mocks.api.signTx).toHaveBeenCalledOnce();
});

test('never submits a stale signature after the wallet API is replaced', async () => {
  let finish: (value: string) => void = () => {};
  const oldApi = mocks.api;
  oldApi.signTx.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const view = renderUi(<DrepRegistration />);
  await next();
  await screen.findByText(wholeText('Refundable deposit: ₳ 713'));
  await next();
  fireEvent.click(screen.getByRole('button', { name: 'Skip profile' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign and submit' }),
  );
  await waitFor(() => expect(oldApi.signTx).toHaveBeenCalledOnce());
  mocks.api = { signTx: vi.fn(), submitTx: vi.fn() };
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DrepRegistration />
    </NextIntlClientProvider>,
  );
  await screen.findByRole('button', { name: 'Continue' });
  await act(async () => finish('witness'));
  expect(oldApi.submitTx).not.toHaveBeenCalled();
  expect(mocks.api.submitTx).not.toHaveBeenCalled();
});

test('an ambiguous submission is followed by its hash without offering another send', async () => {
  mocks.api.submitTx.mockRejectedValue(new Error('Connection lost'));
  await reachReview();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign and submit' }),
  );
  await waitFor(() => expect(push).toHaveBeenCalledOnce());
  expect(mocks.api.submitTx).toHaveBeenCalledOnce();
  cleanup();
  renderUi(<DrepRegistration />);
  expect(
    await screen.findByRole('link', { name: 'Open confirmation page' }),
  ).toHaveAttribute('href', `/en/transactions/${hash}`);
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
});

test('a registration already sent is followed even if the wallet changes before the answer', async () => {
  let finish: (value: string) => void = () => {};
  mocks.api.submitTx.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  await reachReview();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign and submit' }),
  );
  await waitFor(() => expect(mocks.api.submitTx).toHaveBeenCalledOnce());
  cleanup();
  await act(async () => finish(hash));
  expect(findReceipt(hash)?.subject.kind).toBe('registration');
});
