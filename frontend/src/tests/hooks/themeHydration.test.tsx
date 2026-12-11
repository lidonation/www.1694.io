import { test, expect, vi } from 'vitest';
import { act } from '@testing-library/react';
import { renderToString } from 'react-dom/server.node';
import { hydrateRoot } from 'react-dom/client';
import { useTheme } from '@/hooks/useTheme';
import { initializeTheme } from '@/lib/theme/bootstrap';

function Probe() {
  const { theme } = useTheme();
  return <p>{theme}</p>;
}

test('hydrating defaults reconciles a stored dark choice without a mismatch', async () => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  localStorage.setItem('1694.preferences', '{"v":1,"theme":"dark"}');
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Probe />);
  document.body.appendChild(container);
  expect(container.textContent).toBe('system');
  initializeTheme();
  const recoverable = vi.fn();
  let root: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(container, <Probe />, {
      onRecoverableError: recoverable,
    });
  });
  expect(container.textContent).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(recoverable).not.toHaveBeenCalled();
  await act(async () => {
    root.unmount();
  });
  container.remove();
});
