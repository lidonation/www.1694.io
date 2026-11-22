import { test, expect } from 'vitest';
import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import { useScreenDimension } from '@/hooks/useScreenDimension';
import { useIsClient } from '@/hooks/useIsClient';
import {
  GlobalNotificationsProvider,
  useGlobalNotifications,
} from '@/context/globalNotificationContext';

function resizeTo(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
  });
  window.dispatchEvent(new Event('resize'));
}

test('screen dimensions follow window resizes', () => {
  resizeTo(1280);
  const { result } = renderHook(() => useScreenDimension());
  expect(result.current).toEqual({
    screenWidth: 1280,
    isMobile: false,
    pagePadding: 8,
  });
  act(() => resizeTo(500));
  expect(result.current).toEqual({
    screenWidth: 500,
    isMobile: true,
    pagePadding: 2,
  });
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
  act(() => screen.getByText('second').click());
  // A new alert closes the active one; once it has exited, the next shows.
  expect(await screen.findByText('Failed', {}, { timeout: 3000 })).toBeTruthy();
});
