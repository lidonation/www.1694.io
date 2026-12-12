/** @vitest-environment node */
import { test, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useTheme } from '@/hooks/useTheme';

function Probe() {
  const { theme, resolvedTheme } = useTheme();
  return (
    <p>
      {theme}:{resolvedTheme}
    </p>
  );
}

test('server rendering requires no browser APIs and uses the default snapshot', () => {
  expect(renderToString(<Probe />).replace(/<!-- -->/g, '')).toBe(
    '<p>system:light</p>',
  );
});
