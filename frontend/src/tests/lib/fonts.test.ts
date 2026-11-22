import { test, expect, vi } from 'vitest';
import { getFontVariables } from '@/assets/fonts';
import theme from '@/assets/theme';

vi.mock('@/assets/fonts/base', () => ({
  baseFontVariables: 'source-serif source-sans source-code noto-sans',
}));
vi.mock('@/assets/fonts/ja', () => ({
  fontVariables: 'noto-serif-jp noto-sans-jp',
}));
vi.mock('@/assets/fonts/zh', () => ({
  fontVariables: 'noto-serif-sc noto-sans-sc',
}));

test.each(['en', 'de', 'sw', 'vi', 'unknown'])(
  '%s does not activate CJK font families',
  async (locale) => {
    expect(await getFontVariables(locale)).toBe(
      'source-serif source-sans source-code noto-sans',
    );
  },
);

test.each([
  ['ja', 'noto-serif-jp noto-sans-jp'],
  ['zh', 'noto-serif-sc noto-sans-sc'],
])('%s activates only its own CJK pair', async (locale, extra) => {
  expect(await getFontVariables(locale)).toBe(
    `source-serif source-sans source-code noto-sans ${extra}`,
  );
});

test('legacy MUI screens use the sans stack and real semibold weights', () => {
  expect(theme.typography.fontFamily).toBe('var(--font-family-sans)');
  expect(theme.typography.fontWeightRegular).toBe(400);
  expect(theme.typography.fontWeightMedium).toBe(600);
  expect(theme.typography.fontWeightBold).toBe(600);
  expect(theme.typography.button.fontWeight).toBe(600);
});
