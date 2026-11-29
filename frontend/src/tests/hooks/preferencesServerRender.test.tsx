/** @vitest-environment node */
import { expect, test } from 'vitest';
import { renderToString } from 'react-dom/server';
import { usePreferences } from '@/hooks/usePreferences';
import { defaultPreferences } from '@/lib/preferences/types';

function Probe() {
  const { preferences } = usePreferences();
  return <p>{JSON.stringify(preferences)}</p>;
}
test('SSR uses seven defaults without touching browser APIs', () => {
  expect(renderToString(<Probe />)).toBe(
    renderToString(<p>{JSON.stringify(defaultPreferences())}</p>),
  );
});
