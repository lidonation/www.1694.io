import { act } from '@testing-library/react';
import { useEffect } from 'react';
import { expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server.node';
import { hydrateRoot } from 'react-dom/client';
import { usePreferences } from '@/hooks/usePreferences';
import { initializeTheme } from '@/lib/theme/bootstrap';
import { defaultPreferences, PREFERENCES_KEY } from '@/lib/preferences/types';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import {
  getShowAdaHandles,
  useShowAdaHandles,
} from '@/hooks/useShowAdaHandles';

function Probe() {
  const { preferences } = usePreferences();
  return <p>{JSON.stringify(preferences)}</p>;
}
test('hydration starts at server defaults then reads all browser choices without a warning', async () => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const choices = {
    theme: 'dark',
    language: 'ja',
    explorer: 'cexplorer',
    governanceActionView: 'adastat',
    adaAmounts: 'short',
    dates: 'relative',
    timeOfDay: 'local',
    adaHandles: 'hide',
    textSize: 'large',
    reduceMotion: 'on',
    aiPanel: 'on',
    recentVisits: 'off',
  };
  localStorage.setItem(
    '1694.preferences',
    JSON.stringify({ v: 1, ...choices }),
  );
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(<Probe />);
  expect(JSON.parse(container.textContent!)).toEqual(defaultPreferences());
  initializeTheme();
  expect(document.documentElement.dataset.theme).toBe('dark');
  const error = vi.fn();
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(container, <Probe />, { onRecoverableError: error });
  });
  expect(JSON.parse(container.textContent!)).toEqual(choices);
  expect(error).not.toHaveBeenCalled();
  await act(async () => root.unmount());
  container.remove();
  localStorage.removeItem(PREFERENCES_KEY);
});

test.each([
  ['new settings', null, true],
  ['old settings', { v: 1, theme: 'dark' }, true],
  ['stored Hide', { v: 1, adaHandles: 'hide' }, false],
] as const)(
  'passive handles wait for hydration with %s',
  async (_label, stored, shows) => {
    const lookup = vi.fn();
    const states: boolean[] = [];
    function PassiveHandle() {
      const show = useShowAdaHandles();
      useEffect(() => {
        states.push(show);
        if (show) lookup();
      }, [show]);
      return show ? <span>$hopper</span> : null;
    }
    if (stored) localStorage.setItem(PREFERENCES_KEY, JSON.stringify(stored));
    else localStorage.removeItem(PREFERENCES_KEY);
    const container = document.createElement('div');
    document.body.appendChild(container);
    container.innerHTML = renderToString(<PassiveHandle />);
    expect(container).toBeEmptyDOMElement();
    let root!: ReturnType<typeof hydrateRoot>;
    try {
      await act(async () => {
        root = hydrateRoot(container, <PassiveHandle />);
      });
      expect(states[0]).toBe(false);
      expect(lookup).toHaveBeenCalledTimes(shows ? 1 : 0);
      expect(getShowAdaHandles()).toBe(shows);
      expect(container.textContent).toBe(shows ? '$hopper' : '');

      act(() => resetPreferences());
      expect(container.textContent).toBe('$hopper');
      lookup.mockClear();
      act(() => {
        localStorage.setItem(
          PREFERENCES_KEY,
          JSON.stringify({ v: 1, adaHandles: 'hide' }),
        );
        // A retry can run before the other tab's storage event arrives.
        expect(getShowAdaHandles()).toBe(false);
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: PREFERENCES_KEY,
            storageArea: localStorage,
          }),
        );
        expect(getShowAdaHandles()).toBe(false);
      });
      expect(container).toBeEmptyDOMElement();
      expect(lookup).not.toHaveBeenCalled();

      act(() => setPreference('adaHandles', 'show'));
      expect(container.textContent).toBe('$hopper');
      lookup.mockClear();
      act(() => {
        setPreference('adaHandles', 'hide');
        expect(getShowAdaHandles()).toBe(false);
      });
      expect(container).toBeEmptyDOMElement();
      expect(lookup).not.toHaveBeenCalled();
    } finally {
      if (root) await act(async () => root.unmount());
      container.remove();
      localStorage.removeItem(PREFERENCES_KEY);
    }
  },
);
