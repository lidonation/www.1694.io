import { expect, test, vi } from 'vitest';
import { trackTransaction } from '@/lib/trackTransaction';
function deferred() {
  let resolve!: (v: boolean) => void;
  return {
    promise: new Promise<boolean>((r) => {
      resolve = r;
    }),
    resolve: (v: boolean) => resolve(v),
  };
}
test('closing keeps polling; confirmation produces a later notice and invalidates once', async () => {
  const d = deferred();
  const poll = vi.fn(() => d.promise);
  const events = { show: vi.fn(), notice: vi.fn(), confirmed: vi.fn() };
  const tracker = trackTransaction('same-hash', poll, events);
  const checking = tracker.check();
  tracker.dismiss();
  d.resolve(true);
  await checking;
  expect(poll).toHaveBeenCalledWith('same-hash');
  expect(events.confirmed).toHaveBeenCalledOnce();
  expect(events.notice).toHaveBeenCalledWith({
    status: 'confirmed',
    hash: 'same-hash',
  });
  expect(events.show).toHaveBeenCalledTimes(1);
});
test('timeout and polling outage never invalidate; Check again reuses hash and ignores duplicate clicks', async () => {
  const d = deferred();
  const poll = vi
    .fn<(_: string) => Promise<boolean>>()
    .mockRejectedValueOnce(new Error('outage'))
    .mockImplementationOnce(() => d.promise);
  const events = { show: vi.fn(), notice: vi.fn(), confirmed: vi.fn() };
  const tracker = trackTransaction('original', poll, events);
  await tracker.check();
  expect(events.show).toHaveBeenLastCalledWith({
    status: 'timedOut',
    hash: 'original',
  });
  expect(events.confirmed).not.toHaveBeenCalled();
  const checking = tracker.check();
  await tracker.check();
  expect(poll.mock.calls).toEqual([['original'], ['original']]);
  d.resolve(true);
  await checking;
  await tracker.check();
  expect(events.confirmed).toHaveBeenCalledOnce();
  expect(poll).toHaveBeenCalledTimes(2);
});
