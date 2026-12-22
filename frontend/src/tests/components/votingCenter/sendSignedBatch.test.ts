import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { sendSignedBatch } from '@/components/votingCenter/sendSignedBatch';
import axios from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const batch = (state: string) => ({ data: { transactions: [{ state }] } });
const refusal = (status: number, data: unknown = {}) =>
  new AxiosError('refused', undefined, undefined, undefined, {
    status,
    data,
  } as AxiosResponse);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

test.each([
  ['timed out', new AxiosError('timeout of 120000ms exceeded', 'ECONNABORTED')],
  ['met a proxy timeout', refusal(504)],
])('finds a batch the server sent after the request %s', async (_, error) => {
  vi.mocked(axios.post).mockRejectedValue(error);
  vi.mocked(axios.get)
    .mockResolvedValueOnce(batch('ready'))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(batch('submitted'));
  const sent = sendSignedBatch('/batches/one');
  await vi.runAllTimersAsync();
  await expect(sent).resolves.toEqual(batch('submitted').data);
  expect(axios.post).toHaveBeenCalledTimes(1);
});

test('says the outcome is unknown when the batch never settles', async () => {
  vi.mocked(axios.post).mockRejectedValue(new AxiosError('Network Error'));
  vi.mocked(axios.get).mockResolvedValue(batch('ready'));
  const sent = expect(sendSignedBatch('/batches/one')).rejects.toThrow(
    'send_unknown',
  );
  await vi.runAllTimersAsync();
  await sent;
});

test('keeps watching a pending batch until it reaches the network', async () => {
  vi.mocked(axios.post).mockRejectedValue(new AxiosError('Network Error'));
  vi.mocked(axios.get)
    .mockResolvedValueOnce(batch('pending'))
    .mockResolvedValueOnce(batch('ready'))
    .mockResolvedValue(batch('submitted'));
  const sent = sendSignedBatch('/batches/one');
  await vi.runAllTimersAsync();
  await expect(sent).resolves.toEqual(batch('submitted').data);
  expect(axios.get).toHaveBeenCalledTimes(3);
});

test('returns a batch still pending when the watch ends', async () => {
  vi.mocked(axios.post).mockRejectedValue(new AxiosError('Network Error'));
  vi.mocked(axios.get)
    .mockResolvedValueOnce(batch('pending'))
    .mockRejectedValue(new Error('offline'));
  const sent = sendSignedBatch('/batches/one');
  await vi.runAllTimersAsync();
  await expect(sent).resolves.toEqual(batch('pending').data);
});

test('stops watching after a minute when each check is slow', async () => {
  vi.mocked(axios.post).mockRejectedValue(new AxiosError('Network Error'));
  vi.mocked(axios.get).mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(() => resolve(batch('ready')), 10_000),
      ),
  );
  const started = Date.now();
  const sent = expect(sendSignedBatch('/batches/one')).rejects.toThrow(
    'send_unknown',
  );
  await vi.runAllTimersAsync();
  await sent;
  expect(Date.now() - started).toBeLessThanOrEqual(75_000);
  expect(axios.get).toHaveBeenCalledWith('/batches/one', { timeout: 10_000 });
});

test.each([
  ['a refusal code', refusal(503, { code: 'submission_unavailable' })],
  ['a client error', refusal(401)],
])('reports %s at once', async (_, error) => {
  vi.mocked(axios.post).mockRejectedValue(error);
  await expect(sendSignedBatch('/batches/one')).rejects.toBe(error);
  expect(axios.get).not.toHaveBeenCalled();
});
