import { act } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server.node';
import { hydrateRoot } from 'react-dom/client';
import { usePreferences } from '@/hooks/usePreferences';
import { initializeTheme } from '@/lib/theme/bootstrap';
import { defaultPreferences } from '@/lib/preferences/types';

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
});
