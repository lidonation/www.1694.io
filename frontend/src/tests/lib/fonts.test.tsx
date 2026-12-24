import { test, expect, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { LocaleFonts } from '@/assets/fonts/LocaleFonts';
import theme from '@/assets/theme';

vi.mock('next/font/google', () => {
  const face = (name: string) => () => ({ style: { fontFamily: name } });
  return {
    Noto_Serif_JP: face('Noto Serif JP'),
    Noto_Sans_JP: face('Noto Sans JP'),
    Noto_Serif_SC: face('Noto Serif SC'),
    Noto_Sans_SC: face('Noto Sans SC'),
  };
});

const fontStyles = () =>
  Array.from(document.querySelectorAll('style'), (el) => el.textContent)
    .filter((css) => css?.includes('--font-noto'))
    .join('');

// Hoisted styles stay in the head between renders, so these run first.
test.each(['en', 'de', 'sw', 'vi', 'unknown'])(
  '%s does not load CJK font families',
  (locale) => {
    const { container } = render(<LocaleFonts locale={locale} />);
    expect(container).toBeEmptyDOMElement();
    expect(fontStyles()).toBe('');
  },
);

test.each([
  ['ja', 'jp', 'JP'],
  ['zh', 'sc', 'SC'],
])('%s loads its own CJK pair', async (locale, suffix, name) => {
  render(<LocaleFonts locale={locale} />);
  await waitFor(() =>
    expect(fontStyles()).toContain(
      `:root{--font-noto-serif-${suffix}:Noto Serif ${name};--font-noto-sans-${suffix}:Noto Sans ${name}}`,
    ),
  );
});

test('legacy MUI screens use the sans stack and real semibold weights', () => {
  expect(theme.typography.fontFamily).toBe('var(--font-family-sans)');
  expect(theme.typography.fontWeightRegular).toBe(400);
  expect(theme.typography.fontWeightMedium).toBe(600);
  expect(theme.typography.fontWeightBold).toBe(600);
  expect(theme.typography.button.fontWeight).toBe(600);
});
