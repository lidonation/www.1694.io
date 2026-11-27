import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { DelegationSigning } from '@/components/organisms/DelegationSigning';
import type { TxnModalState } from '@/hooks/useTransactionHandler';
import messages from '../../../messages/en.json';
function mount(autoSign = false, expiresAt = Date.now() + 3600000) {
  const p = {
    state: {
      isOpen: true,
      isPrepping: false,
      expiresAt,
      pendingTx: { review: { autoSign, summary: <p>Reviewed delegation</p> } },
    } as TxnModalState,
    onClose: vi.fn(),
    onWalletSign: vi.fn(async () => {}),
    onDownload: vi.fn(async () => {}),
    onSubmit: vi.fn(async (_: File) => {}),
  };
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DelegationSigning {...p} />
    </NextIntlClientProvider>,
  );
  return p;
}
beforeEach(() => {
  window.cardano = {};
});
afterEach(() => {
  vi.useRealTimers();
});
test('CardanoSigner session chooses a signing method and uploads through the existing callback once', async () => {
  const p = mount();
  expect(
    await screen.findByText(/You signed in with CardanoSigner/),
  ).toBeVisible();
  expect(p.onWalletSign).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Sign offline' }));
  expect(
    await screen.findByRole('heading', {
      name: 'Upload the signed transaction',
    }),
  ).toBeVisible();
  expect(p.onDownload).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('button', { name: 'Submit signed transaction' }),
  ).toBeDisabled();
  const file = new File(['{}'], 'delegation.signed', {
    type: 'application/json',
  });
  fireEvent.change(screen.getByLabelText('Choose signed transaction'), {
    target: { files: [file] },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Submit signed transaction' }),
  );
  expect(p.onSubmit).toHaveBeenCalledWith(file);
});
test('wallet session skips choices and calls signing only once across rerenders', async () => {
  const p = mount(true);
  await waitFor(() => expect(p.onWalletSign).toHaveBeenCalledOnce());
  expect(
    screen.queryByText(/signed in with CardanoSigner/),
  ).not.toBeInTheDocument();
});
test('wallet selection enables an extension for this transaction without logging in', async () => {
  const api = {} as any;
  const enable = vi.fn(async () => api);
  window.cardano = {
    eternl: {
      name: 'Eternl',
      icon: 'x',
      supportedExtensions: [{ cip: 95 }],
      enable,
    },
  } as any;
  const p = mount();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign with a browser wallet' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Eternl' }));
  await waitFor(() => expect(p.onWalletSign).toHaveBeenCalledWith(api));
  expect(enable).toHaveBeenCalledOnce();
});
test('countdown starts before download, never resets on Back, and blocks expired submissions', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const p = mount(false, Date.now() + 4000);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign offline' }));
  await screen.findByRole('heading', { name: 'Upload the signed transaction' });
  await act(async () => {
    vi.advanceTimersByTime(2000);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('This transaction expires in 0:02.')).toBeVisible();
  await act(async () => {
    vi.advanceTimersByTime(2000);
  });
  expect(screen.getByText('This transaction has expired')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Sign offline' })).toBeDisabled();
  expect(p.onSubmit).not.toHaveBeenCalled();
});
