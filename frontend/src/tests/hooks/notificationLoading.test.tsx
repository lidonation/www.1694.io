import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Snackbar = typeof import('@/context/NotificationSnackbar');
type Alerts = ReturnType<typeof useGlobalNotifications>;

const loads = vi.hoisted(() => ({
  pending: [] as {
    resolve: (module: unknown) => void;
    reject: (error: Error) => void;
  }[],
}));
vi.mock('@/context/loadNotificationSnackbar', () => ({
  loadNotificationSnackbar: () =>
    new Promise((resolve, reject) => loads.pending.push({ resolve, reject })),
}));
vi.mock('@/lib/whenIdle', () => ({ whenIdle: () => () => {} }));

import {
  GlobalNotificationsProvider,
  useGlobalNotifications,
} from '@/context/globalNotificationContext';

let snackbar: Snackbar;
const captured = vi.fn<(value: Alerts) => void>();
const alerts = () => captured.mock.lastCall![0];
function Capture() {
  captured(useGlobalNotifications());
  return null;
}

beforeEach(async () => {
  loads.pending.length = 0;
  snackbar = await import('@/context/NotificationSnackbar');
  vi.useFakeTimers();
  render(
    <GlobalNotificationsProvider>
      <Capture />
    </GlobalNotificationsProvider>,
  );
});
afterEach(() => vi.useRealTimers());

const finishLoad = () =>
  act(async () => loads.pending.at(-1)!.resolve(snackbar));
/** Long enough for a queued alert to replace the one on screen. */
async function nextAlert() {
  // In steps, so each state change renders and starts the next timer.
  for (let step = 0; step < 8; step++)
    await act(() => vi.advanceTimersByTimeAsync(250));
}

test('alerts sent before the snackbar loads are all shown after it does', async () => {
  act(() => alerts().addSuccessAlert('Saved', false));
  act(() => alerts().addErrorAlert('Failed', false));
  await finishLoad();
  expect(screen.getByText('Saved')).toBeInTheDocument();
  await nextAlert();
  expect(screen.queryByText('Saved')).toBeNull();
  expect(screen.getByText('Failed')).toBeInTheDocument();
});

test('alerts sent together are shown one after the other', async () => {
  act(() => alerts().addSuccessAlert('Saved', false));
  await finishLoad();
  expect(screen.getByText('Saved')).toBeInTheDocument();
  act(() => {
    alerts().addWarningAlert('Slow', false);
    alerts().addErrorAlert('Failed', false);
  });
  await nextAlert();
  expect(screen.getByText('Slow')).toBeInTheDocument();
  await nextAlert();
  expect(screen.getByText('Failed')).toBeInTheDocument();
});

test('a failed load is tried again with the next alert', async () => {
  act(() => alerts().addErrorAlert('Offline', false));
  await act(async () => loads.pending[0].reject(new Error('offline')));
  expect(loads.pending).toHaveLength(1);
  act(() => alerts().addSuccessAlert('Online', false));
  expect(loads.pending).toHaveLength(2);
  await finishLoad();
  expect(screen.getByText('Offline')).toBeInTheDocument();
  await nextAlert();
  expect(screen.getByText('Online')).toBeInTheDocument();
});
