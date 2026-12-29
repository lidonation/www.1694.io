// Alerts load their snackbar on demand; have it ready so only the queue is timed.
import '@/context/NotificationSnackbar';
import { test, expect, vi } from 'vitest';
import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import { useScreenDimension } from '@/hooks/useScreenDimension';
import { useIsClient } from '@/hooks/useIsClient';
import {
  GlobalNotificationsProvider,
  useGlobalNotifications,
} from '@/context/globalNotificationContext';

let width = 1280;
const listeners = new Set<() => void>();
function resizeTo(next: number) {
  width = next;
  listeners.forEach((notify) => notify());
}

test('screen dimensions follow window resizes without reading the layout', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return width < Number(/width < (\d+)px/.exec(query)![1]);
    },
    addEventListener: (_: string, notify: () => void) => listeners.add(notify),
    removeEventListener: (_: string, notify: () => void) =>
      listeners.delete(notify),
  }));
  const innerWidth = vi.spyOn(window, 'innerWidth', 'get');
  const { result } = renderHook(() => useScreenDimension());
  expect(result.current).toEqual({ isMobile: false, isDesktop: true });
  act(() => resizeTo(800));
  expect(result.current).toEqual({ isMobile: false, isDesktop: false });
  act(() => resizeTo(500));
  expect(result.current).toEqual({ isMobile: true, isDesktop: false });
  expect(innerWidth).not.toHaveBeenCalled();
  innerWidth.mockRestore();
  vi.unstubAllGlobals();
});

test('useIsClient is true once rendered in the browser', () => {
  const { result } = renderHook(() => useIsClient());
  expect(result.current).toBe(true);
});

function Trigger() {
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();
  return (
    <>
      <button onClick={() => addSuccessAlert('Saved', false)}>first</button>
      <button onClick={() => addErrorAlert('Failed', false)}>second</button>
    </>
  );
}

test('queued alerts show one at a time, the next after the current closes', async () => {
  render(
    <GlobalNotificationsProvider>
      <Trigger />
    </GlobalNotificationsProvider>,
  );
  act(() => screen.getByText('first').click());
  expect(await screen.findByText('Saved')).toBeTruthy();
  // White text is unreadable on the light status colours of the dark theme.
  expect(screen.getByTestId('alert-success').style.color).toBe(
    'var(--action-on-primary)',
  );
  act(() => screen.getByText('second').click());
  // A new alert closes the active one; once it has exited, the next shows.
  expect(await screen.findByText('Failed', {}, { timeout: 3000 })).toBeTruthy();
});
