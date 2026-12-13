import { afterEach, expect, test, vi } from 'vitest';
import {
  CardanoMeshProvider,
  waitForWallet,
} from '@/auth/providers/cardanoMeshProvider';

vi.mock('@meshsdk/core', () => ({
  BrowserWallet: {
    enable: vi.fn().mockRejectedValue(new Error('Wallet is locked')),
  },
}));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  Reflect.deleteProperty(window, 'cardano');
});

test('waits for a wallet extension that injects itself after the page loads', async () => {
  vi.useFakeTimers();
  let done = false;
  const waiting = waitForWallet('eternl').then(() => (done = true));
  await vi.advanceTimersByTimeAsync(300);
  expect(done).toBe(false);
  Object.assign(window, { cardano: { eternl: {} } });
  await vi.advanceTimersByTimeAsync(150);
  await waiting;
  expect(done).toBe(true);
});

test('gives up waiting after a few seconds when the extension never arrives', async () => {
  vi.useFakeTimers();
  const waiting = waitForWallet('eternl');
  await vi.advanceTimersByTimeAsync(3200);
  await expect(waiting).resolves.toBeUndefined();
});

test('a silent reconnect that fails keeps the saved wallet so the next load can retry', async () => {
  localStorage.setItem('wallet_data_name', JSON.stringify('eternl'));
  Object.assign(window, { cardano: { eternl: {} } });
  const provider = new CardanoMeshProvider();
  const result = await provider.reconnect({ silent: true });
  expect(result.success).toBe(false);
  expect(JSON.parse(localStorage.getItem('wallet_data_name')!)).toBe('eternl');
});
